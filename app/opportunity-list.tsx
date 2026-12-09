'use client';
import {useState} from 'react';
import {AlertTriangle,ArrowUpRight,Bookmark,Car,Check,Clock3,MapPin,Sparkles,TrendingDown} from 'lucide-react';
import ApplicationComposer from './application-composer';
import type {FinanceProfile,HousingProfile,JobProfile} from '../lib/preferences';
import {emptyFinance,emptyHousing,emptyJobs} from '../lib/preferences';
import type {Job,Home,Match,HomeMatch} from '../lib/matching';
import {homeMonthlyCost,currentMonthly,rentOrBuy} from '../lib/home-costs';
import {affordability} from '../lib/mortgage';
import {yearlyUnits,type PayUnit} from '../lib/pay';
import {checklistItems} from '../lib/pipeline';
import type {MarketRate} from '../lib/rates';
import type {Commute} from '../lib/commute';
export type Opportunity={id:string;url:string;name:string;state:string;available:number;source_name:string;listing:Job|Home;match:Match|HomeMatch;updated:number;created?:number;notes?:string|null;follow_up?:number|null;viewing?:number|null;checklist?:string|null};
export type Fit={enabled:boolean;labels:Record<string,string>;scores:Record<string,number>};
type TrackPatch={notes?:string;followUp?:string|null;viewing?:string|null;checklist?:string[]};
const jobStages:[string,string][]=[['saved','Saved'],['applied','Applied'],['interview','Interview'],['offer','Offer'],['rejected','Not selected']];
const homeStages:[string,string][]=[['saved','Saved'],['contacted','Contacted'],['interview','Viewing booked'],['applied','Applied'],['offer','Approved'],['rejected','Declined']];
const pipeline=['saved','contacted','applied','interview','offer','rejected'];
const fitText:Record<string,string>={close:'Closest to your profile',moderate:'Some overlap with your profile',distant:'Less overlap with your profile'};
const unitText:Record<string,string>={HOUR:'hour',DAY:'day',WEEK:'week',BIWEEK:'two weeks',MONTH:'month',YEAR:'year'};
const money=(n:number)=>`$${Math.round(n).toLocaleString('en-CA')}`;
export function ago(t:number|undefined,now:number):string{
 if(!t||!now)return '';const m=Math.max(0,Math.round((now-t)/60000));
 if(m<1)return 'just now';if(m<60)return `${m} min ago`;const h=Math.round(m/60);if(h<48)return `${h} hour${h===1?'':'s'} ago`;const d=Math.round(h/24);return `${d} days ago`;
}
export function payLabel(j:Job):string{
 if(j.salary===null||j.salary===undefined)return 'Pay not provided';
 const top=j.salaryMax&&j.salaryMax>j.salary?j.salaryMax:null,cents=!Number.isInteger(j.salary)||(top!==null&&!Number.isInteger(top));
 const format=(v:number)=>v.toLocaleString(undefined,cents?{minimumFractionDigits:2,maximumFractionDigits:2}:{maximumFractionDigits:2});
 const range=top!==null?`${format(j.salary)}–${format(top)}`:format(j.salary);
 return `${j.currency||'Currency not given'} ${range}${j.salaryUnit?` / ${unitText[j.salaryUnit]??j.salaryUnit.toLowerCase()}`:' · pay period not provided'}${j.paySource==='text'?' · read from the posting text':''}`;
}
// The home price a job's pay alone could support, under the stress test and CMHC debt limits.
export function homeForPay(j:Job,p:JobProfile,f:FinanceProfile,rate:number):number|null{
 const unit=j.salaryUnit.toUpperCase();if(j.salary===null||j.currency!=='CAD'||!['HOUR','WEEK','BIWEEK','MONTH','YEAR'].includes(unit))return null;
 const income=j.salary*yearlyUnits(unit as PayUnit,p.hoursPerWeek??40);
 return affordability({income,debts:f.debts??0,down:f.saved,rate,years:f.years||25,eligible30:f.firstTime,taxRate:(f.taxRate??1.3086)/100,heating:f.heating??150})?.maxPrice??null;
}
export function priceLabel(h:Home):string{
 if(h.price===null)return 'Price not provided';
 const kind=rentOrBuy(h);
 return `${h.currency||'Currency not given'} ${h.price.toLocaleString()}${kind==='rent'?' / month':''}${h.units?.length?' and up':''}`;
}
const day=(t:number|null|undefined)=>t?new Date(t).toISOString().slice(0,10):'';
const localTime=(t:number|null|undefined)=>{if(!t)return '';const d=new Date(t);return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);};
function Tracker({item,track,kind}:{item:Opportunity;track:(id:string,patch:TrackPatch)=>Promise<void>;kind:'jobs'|'housing'}){
 const [notes,setNotes]=useState(item.notes??''),[follow,setFollow]=useState(day(item.follow_up)),[viewing,setViewing]=useState(localTime(item.viewing)),[busy,setBusy]=useState(false),[status,setStatus]=useState('');
 const [ticked,setTicked]=useState<string[]>((item.checklist??'').split(',').filter(Boolean));
 const buying=kind==='housing'&&rentOrBuy(item.listing as Home)==='buy',items=buying?checklistItems.buy:checklistItems.rent;
 async function save(){setBusy(true);setStatus('');try{await track(item.id,kind==='housing'?{notes,followUp:follow||null,viewing:viewing?new Date(viewing).toISOString():null,checklist:ticked}:{notes,followUp:follow||null});setStatus('Saved.');}catch(e){setStatus(e instanceof Error?e.message:'Could not save.');}finally{setBusy(false);}}
 const summary=kind==='housing'&&item.viewing?` · viewing ${new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}).format(item.viewing)}`:item.follow_up?` · ${day(item.follow_up)}`:'';
 return <details className="review-notes tracker"><summary>{kind==='housing'?'Notes, viewing & checklist':'Notes & follow-up'}{summary}</summary>
  <label>Notes<textarea rows={3} maxLength={4000} value={notes} onChange={e=>setNotes(e.target.value)} placeholder={kind==='housing'?'Landlord contact, questions to ask, what you noticed':'Contacts, interview times, what to prepare'}/></label>
  {kind==='housing'&&<label>Viewing<input type="datetime-local" value={viewing} onChange={e=>setViewing(e.target.value)}/></label>}
  <label>Follow-up reminder<input type="date" value={follow} onChange={e=>setFollow(e.target.value)}/></label>
  {kind==='housing'&&<fieldset className="checklist"><legend>{buying?'Before you buy':'Ready to apply'}</legend>{items.map(([key,label])=><label className="check-label" key={key}><input type="checkbox" checked={ticked.includes(key)} onChange={e=>setTicked(e.target.checked?[...ticked,key]:ticked.filter(x=>x!==key))}/>{label}</label>)}</fieldset>}
  <p className="field-hint">{kind==='housing'?'Viewing reminders arrive about two hours before; follow-ups on the day. Both follow your email and device alert settings.':'The reminder arrives in Alert inbox and follows your email and device alert settings.'}</p>
  <button type="button" className="btn small" disabled={busy} onClick={()=>void save()}>{busy?'Saving…':'Save'}</button><span className="field-hint" role="status"> {status}</span>
 </details>;
}
function mapLink(h:Home):string{
 const q=h.lat!=null&&h.lon!=null?`${h.lat},${h.lon}`:h.location;
 return `https://maps.apple.com/?q=${encodeURIComponent(q)}`;
}
function HomeDetails({item,housing,finance,rate,commute,now}:{item:Opportunity;housing:HousingProfile;finance:FinanceProfile;rate:number|null;commute?:Commute[];now:number}){
 const h=item.listing as Home,m=item.match as HomeMatch,cost=homeMonthlyCost(h,housing,finance,rate);
 const [map,setMap]=useState(false);
 const drop=h.history?.length&&h.price!==null?h.history[h.history.length-1].price-h.price:0;
 const days=item.created&&now?Math.floor((now-item.created)/86400000):0;
 const facts=[h.bedrooms!=null?`${h.bedrooms===0?'Studio':`${h.bedrooms} bed`}`:'',h.bathrooms!=null?`${h.bathrooms} bath`:'',h.sqft?`${h.sqft.toLocaleString('en-CA')} sq ft`:'',h.lotSqft&&rentOrBuy(h)==='buy'?`${(h.lotSqft/43560).toFixed(2)} acre lot`:'',h.available?h.available==='now'?'Available now':`Available ${h.available}`:''].filter(Boolean);
 return <>
  {h.photos[0]&&(
   // Listing photos come from many hosts, which next/image would need allow-listed one by one.
   // eslint-disable-next-line @next/next/no-img-element
   <img className="home-photo" src={h.photos[0]} alt="" loading="lazy" referrerPolicy="no-referrer" decoding="async"/>
  )}
  <p className="result-price">{priceLabel(h)}{h.status?` · ${h.status}`:''}</p>
  {facts.length>0&&<p className="home-facts">{facts.join(' · ')}</p>}
  {h.units&&h.units.length>1&&<p className="field-hint">Unit types: {h.units.map(u=>[u.name,u.bedrooms!=null?`${u.bedrooms} bed`:'',u.price?money(u.price):''].filter(Boolean).join(' ')).join(' · ')}</p>}
  {h.features&&h.features.length>0&&<div className="keyword-list">{h.features.slice(0,6).map(f=><span key={f}>{f}</span>)}</div>}
  <div className="result-meta">{drop>0&&<span className="status-pill good"><TrendingDown size={11}/> Price dropped {money(drop)}</span>}{days>=30&&item.available>0&&<span className="status-pill">Seen for {days} days</span>}{h.source==='email'&&<span className="status-pill">From an alert email</span>}{h.source==='manual'&&<span className="status-pill">Added by you</span>}</div>
  {cost&&<details className="cost-box"><summary><strong>{money(cost.total)}/month</strong> {cost.kind==='buy'?'to own (estimate)':'all-in (estimate)'}{cost.vsCurrent!==undefined&&currentMonthly(housing)!==null?` · ${money(Math.abs(cost.vsCurrent))} ${cost.vsCurrent>=0?'more':'less'} than your place (${money(Math.abs(cost.vsCurrent*12))} a year)`:''}</summary>
   <ul>{cost.parts.map(x=><li key={x.label}><span>{x.label}</span><span>{money(x.amount)}</span></li>)}</ul>
   {cost.perSqft&&<p className="field-hint">{cost.kind==='rent'?`$${cost.perSqft.toFixed(2)} per sq ft per month`:`${money(cost.perSqft)} per sq ft`}</p>}
   {cost.notes.map(n=><p className="field-hint" key={n}>{n}</p>)}
  </details>}
  {m.flags&&m.flags.length>0&&<div className="flag-box" role="note"><AlertTriangle size={15} aria-hidden="true"/><div><strong>Before you pay anything</strong><ul>{m.flags.map(f=><li key={f}>{f}</li>)}</ul></div></div>}
  {commute&&commute.length>0&&<p className="field-hint commute"><Car size={13} aria-hidden="true"/> {commute.map(c=>`${c.minutes} min to ${c.label} (${c.km} km)`).join(' · ')}</p>}
  {(h.location||h.lat!=null)&&<p className="field-hint"><a className="text-link" href={mapLink(h)} target="_blank" rel="noreferrer noopener"><MapPin size={12}/> Open in Maps</a>{h.lat!=null&&h.lon!=null&&<> · <button type="button" className="text-link" onClick={()=>setMap(!map)}>{map?'Hide map':'Show map'}</button></>}</p>}
  {map&&h.lat!=null&&h.lon!=null&&<iframe className="home-map" title={`Map of ${h.title}`} loading="lazy" referrerPolicy="no-referrer" src={`https://www.openstreetmap.org/export/embed.html?bbox=${h.lon-0.01},${h.lat-0.006},${h.lon+0.01},${h.lat+0.006}&marker=${h.lat},${h.lon}`}/>}
 </>;
}
export default function Opportunities({kind,items,update,profile=emptyJobs,housing=emptyHousing,finance=emptyFinance,rate=null,fit,track,now=0,commute}:{profile?:JobProfile;housing?:HousingProfile;finance?:FinanceProfile;rate?:MarketRate|null;kind:'jobs'|'housing';items:Opportunity[];update:(id:string,state:string)=>Promise<void>;fit?:Fit;track?:(id:string,patch:TrackPatch)=>Promise<void>;now?:number;commute?:Record<string,Commute[]>}){
 const [filter,setFilter]=useState('matches'),[sort,setSort]=useState('newest'),[pending,setPending]=useState(''),[selected,setSelected]=useState<string[]>([]);
 const marketRate=rate?.rate??null,stages=kind==='jobs'?jobStages:homeStages;
 const compared=items.filter(i=>selected.includes(i.id));
 const monthly=(i:Opportunity)=>kind==='housing'?homeMonthlyCost(i.listing as Home,housing,finance,marketRate)?.total??Infinity:0;
 const shown=items.filter(i=>filter==='saved'?pipeline.includes(i.state):filter==='all'?i.state!=='dismissed':i.match.relevant&&i.state!=='dismissed'&&i.available)
  .sort((a,b)=>sort==='fit'&&fit?.enabled?(fit.scores[b.url]??-1)-(fit.scores[a.url]??-1):sort==='cost'?monthly(a)-monthly(b):(b.created??b.updated)-(a.created??a.updated));
 const current=kind==='housing'&&housing.current?.rent?housing.current:null;
 const homeRows:[string,(i:Opportunity)=>string][]=[
  ['Monthly cost',i=>{const c=homeMonthlyCost(i.listing as Home,housing,finance,marketRate);return c?`${money(c.total)}${c.kind==='buy'?' to own':''}`:'Not enough detail';}],
  ['vs your place',i=>{const c=homeMonthlyCost(i.listing as Home,housing,finance,marketRate);return c?.vsCurrent===undefined?'Add your current rent':`${c.vsCurrent>=0?'+':'−'}${money(Math.abs(c.vsCurrent))}/mo · ${c.vsCurrent>=0?'+':'−'}${money(Math.abs(c.vsCurrent*12))}/yr`;}],
  ['Price',i=>priceLabel(i.listing as Home)],
  ['Bedrooms / baths',i=>{const h=i.listing as Home;return `${h.bedrooms??'?'} / ${h.bathrooms??'?'}`;}],
  ['Size',i=>{const h=i.listing as Home;return h.sqft?`${h.sqft.toLocaleString('en-CA')} sq ft`:'Not provided';}],
  ['Per sq ft',i=>{const h=i.listing as Home,c=homeMonthlyCost(h,housing,finance,marketRate);return c?.perSqft?c.kind==='rent'?`$${c.perSqft.toFixed(2)}/mo`:money(c.perSqft):'Not provided';}],
  ['Features',i=>(i.listing as Home).features?.join(', ')||'Not listed'],
  ['Commute',i=>commute?.[i.url]?.map(c=>`${c.minutes} min to ${c.label}`).join(', ')||'Not available'],
  ['Available',i=>{const h=i.listing as Home;return h.available==='now'?'Now':h.available||'Not provided';}],
  ['Location',i=>i.listing.location||'Not provided'],
 ];
 const jobRows:[string,(i:Opportunity)=>string][]=[['Location',i=>i.listing.location||'Not provided'],['Pay',i=>payLabel(i.listing as Job)],['Employer',i=>(i.listing as Job).company||'Not provided'],['Employment',i=>(i.listing as Job).employment||'Not provided'],['Deadline',i=>(i.listing as Job).expires||'Not provided'],['First seen',i=>ago(i.created,now)||'Not recorded']];
 const currentValue=(label:string)=>{if(!current)return '';const r=current.rent!==null?current.rent+(current.utilities??0):null;return ({'Monthly cost':r!==null?money(r):'—','vs your place':'—','Price':current.rent!==null?`CAD ${current.rent.toLocaleString()} / month`:'—','Bedrooms / baths':`${current.bedrooms??'?'} / ?`,'Size':current.sqft?`${current.sqft.toLocaleString('en-CA')} sq ft`:'—','Per sq ft':current.rent&&current.sqft?`$${(current.rent/current.sqft).toFixed(2)}/mo`:'—'} as Record<string,string>)[label]??'—';};
 return <section className="watch-panel"><div className="section-header"><div><h2>{kind==='jobs'?'Job matches':'Property matches'} <span className="count-pill">{shown.length}</span></h2><p>From the sources you choose. Newest first, so you can be early. Follow the original link to review the details.</p></div><div className="toolbar-group"><label className="select-control"><span className="sr-only">Filter opportunities</span><select value={filter} onChange={e=>setFilter(e.target.value)}><option value="matches">Matching & available</option><option value="saved">My pipeline</option><option value="all">All discovered</option></select></label>{(kind==='housing'||fit?.enabled)&&<label className="select-control"><span className="sr-only">Sort matches</span><select value={sort} onChange={e=>setSort(e.target.value)}><option value="newest">Newest first</option>{kind==='jobs'?<option value="fit">Closest to my profile (AI)</option>:<option value="cost">Lowest monthly cost</option>}</select></label>}</div></div>
 {kind==='jobs'&&fit?.enabled&&<p className="field-hint fit-note"><Sparkles size={13} aria-hidden="true"/> AI ordering compares your saved titles and skills with each posting. It is an estimate, not a qualification check, and never hides a job.</p>}
 {compared.length>0&&<div className="comparison-panel"><h3>Compare {compared.length} selected {kind==='jobs'?'jobs':'homes'}</h3><p>{kind==='housing'?'Monthly costs are estimates from your money settings. Missing details need confirmation at the source.':'Published information only. Missing details need confirmation at the source.'}</p><button className="btn small" onClick={()=>setSelected([])}>Clear comparison</button><div className="comparison-scroll"><table><thead><tr><th scope="col">Detail</th>{current&&<th scope="col">{current.label||'Your place'}</th>}{compared.map(i=><th scope="col" key={i.id}><a href={i.url} target="_blank" rel="noreferrer noopener">{i.name}</a></th>)}</tr></thead><tbody>{(kind==='jobs'?jobRows:homeRows).map(([label,value])=><tr key={label}><th scope="row">{label}</th>{current&&<td>{currentValue(label)}</td>}{compared.map(i=><td key={i.id}>{value(i)}</td>)}</tr>)}</tbody></table></div></div>}
 {shown.length?<div className="opportunity-grid">{shown.map(i=>{const j=i.listing as Job,label=fit?.labels[i.url],home=kind==='jobs'&&marketRate?homeForPay(j,profile,finance,finance.rate??marketRate):null;return <article className="opportunity-card" key={i.id}><div className="result-meta"><span className="status-pill">{'band' in i.match?i.match.band:i.match.relevant?'Property match':'Property lead'}</span>{kind==='jobs'&&label&&<span className="status-pill" title="AI estimate"><Sparkles size={11} aria-hidden="true"/> {fitText[label]}</span>}{!i.available&&<span className="status-pill paused">Not present on latest complete source check</span>}</div><h3><a href={i.url} target="_blank" rel="noreferrer noopener">{i.name}<ArrowUpRight size={16}/></a></h3><p className="result-location"><MapPin size={14} aria-hidden="true"/>{i.listing.location||'Location not provided'}{kind==='jobs'&&j.company?` · ${j.company}`:''}</p>
  {i.created&&now>0&&<p className="field-hint"><Clock3 size={12} aria-hidden="true"/> First seen {ago(i.created,now)}{kind==='jobs'&&j.posted?` · posted ${j.posted.slice(0,10)}`:''}{kind==='jobs'&&j.expires?` · closes ${j.expires.slice(0,10)}`:''}</p>}
  {kind==='jobs'&&<p className="result-price">{payLabel(j)}</p>}
  {kind==='jobs'&&home!==null&&<p className="field-hint">This pay alone could support a home of about {money(home)} (stress-tested estimate{finance.saved!==null?' with your savings':' with the minimum down payment'}).</p>}
  {kind==='housing'&&<HomeDetails item={i} housing={housing} finance={finance} rate={marketRate} commute={commute?.[i.url]} now={now}/>}
  <ul className="match-reasons">{i.match.reasons.map((r,n)=><li key={n}><Check size={13} aria-hidden="true"/>{r}</li>)}</ul>{i.match.review.length>0&&<details className="review-notes"><summary>What to review</summary><ul>{i.match.review.map((r,n)=><li key={n}>{r}</li>)}</ul></details>}
  {kind==='jobs'&&<ApplicationComposer job={j} profile={profile}/>}
  {track&&pipeline.includes(i.state)&&<Tracker item={i} track={track} kind={kind}/>}
  <label className="check-label"><input type="checkbox" checked={selected.includes(i.id)} disabled={!selected.includes(i.id)&&selected.length>=3} onChange={e=>setSelected(e.target.checked?[...selected,i.id]:selected.filter(id=>id!==i.id))}/>Compare (up to 3)</label><div className="result-footer"><span>{i.source_name}</span><label><span className="sr-only">Status for {i.name}</span><select aria-label={`Status for ${i.name}`} disabled={pending===i.id} value={i.state} onChange={async e=>{setPending(i.id);try{await update(i.id,e.target.value);}finally{setPending('');}}}><option value="new">New</option>{stages.map(([v,t])=><option key={v} value={v}>{t}</option>)}<option value="dismissed">Dismissed</option></select></label></div>
 </article>;})}</div>:<div className="empty-state compact"><Bookmark size={26}/><h3>{filter==='saved'?'Keep the promising ones close.':'Your next match starts with a source.'}</h3><p>{filter==='saved'?(kind==='housing'?'Change a home’s status to Saved, Contacted or Viewing booked to track it here, with viewing reminders and a checklist.':'Change a result’s status to Saved, Applied or Interview to track it here. Saved jobs with a published deadline get a reminder two days before it closes.'):'Add a source below and check it. Structured listings appear here; matching changes on ordinary pages appear in the alert inbox.'}</p></div>}
 </section>;
}
