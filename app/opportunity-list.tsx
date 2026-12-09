'use client';
import {useState} from 'react';
import {ArrowUpRight,Bookmark,Check,Clock3,MapPin,Sparkles} from 'lucide-react';
import ApplicationComposer from './application-composer';
import type {JobProfile} from '../lib/preferences';
import {emptyJobs} from '../lib/preferences';
import type {Job,Home,Match} from '../lib/matching';
export type Opportunity={id:string;url:string;name:string;state:string;available:number;source_name:string;listing:Job|Home;match:Match|{relevant:boolean;reasons:string[];review:string[]};updated:number;created?:number;notes?:string|null;follow_up?:number|null};
export type Fit={enabled:boolean;labels:Record<string,string>;scores:Record<string,number>};
const pipeline=['saved','applied','interview','offer','rejected'];
const fitText:Record<string,string>={close:'Closest to your profile',moderate:'Some overlap with your profile',distant:'Less overlap with your profile'};
const unitText:Record<string,string>={HOUR:'hour',DAY:'day',WEEK:'week',BIWEEK:'two weeks',MONTH:'month',YEAR:'year'};
export function ago(t:number|undefined,now:number):string{
 if(!t||!now)return '';const m=Math.max(0,Math.round((now-t)/60000));
 if(m<1)return 'just now';if(m<60)return `${m} min ago`;const h=Math.round(m/60);if(h<48)return `${h} hour${h===1?'':'s'} ago`;const d=Math.round(h/24);return `${d} days ago`;
}
export function payLabel(j:Job):string{
 if(j.salary===null||j.salary===undefined)return 'Pay not provided';
 const top=j.salaryMax&&j.salaryMax>j.salary?j.salaryMax:null,cents=!Number.isInteger(j.salary)||(top!==null&&!Number.isInteger(top));
 const money=(v:number)=>v.toLocaleString(undefined,cents?{minimumFractionDigits:2,maximumFractionDigits:2}:{maximumFractionDigits:2});
 const range=top!==null?`${money(j.salary)}–${money(top)}`:money(j.salary);
 return `${j.currency||'Currency not given'} ${range}${j.salaryUnit?` / ${unitText[j.salaryUnit]??j.salaryUnit.toLowerCase()}`:' · pay period not provided'}${j.paySource==='text'?' · read from the posting text':''}`;
}
const day=(t:number|null|undefined)=>t?new Date(t).toISOString().slice(0,10):'';
function Tracker({item,track}:{item:Opportunity;track:(id:string,patch:{notes?:string;followUp?:string|null})=>Promise<void>}){
 const [notes,setNotes]=useState(item.notes??''),[follow,setFollow]=useState(day(item.follow_up)),[busy,setBusy]=useState(false),[status,setStatus]=useState('');
 async function save(){setBusy(true);setStatus('');try{await track(item.id,{notes,followUp:follow||null});setStatus('Saved.');}catch(e){setStatus(e instanceof Error?e.message:'Could not save.');}finally{setBusy(false);}}
 return <details className="review-notes tracker"><summary>Notes & follow-up{item.follow_up?` · ${day(item.follow_up)}`:''}</summary>
  <label>Notes<textarea rows={3} maxLength={4000} value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Contacts, interview times, what to prepare"/></label>
  <label>Follow-up reminder<input type="date" value={follow} onChange={e=>setFollow(e.target.value)}/></label>
  <p className="field-hint">The reminder arrives in Alert inbox and follows your email and device alert settings.</p>
  <button type="button" className="btn small" disabled={busy} onClick={()=>void save()}>{busy?'Saving…':'Save notes'}</button><span className="field-hint" role="status"> {status}</span>
 </details>;
}
export default function Opportunities({kind,items,update,profile=emptyJobs,fit,track,now=0}:{profile?:JobProfile;kind:'jobs'|'housing';items:Opportunity[];update:(id:string,state:string)=>Promise<void>;fit?:Fit;track?:(id:string,patch:{notes?:string;followUp?:string|null})=>Promise<void>;now?:number}){
 const [filter,setFilter]=useState('matches'),[sort,setSort]=useState('newest'),[pending,setPending]=useState(''),[selected,setSelected]=useState<string[]>([]);
 const compared=items.filter(i=>selected.includes(i.id));
 const shown=items.filter(i=>filter==='saved'?pipeline.includes(i.state):filter==='all'?i.state!=='dismissed':i.match.relevant&&i.state!=='dismissed'&&i.available)
  .sort((a,b)=>sort==='fit'&&fit?.enabled?(fit.scores[b.url]??-1)-(fit.scores[a.url]??-1):(b.created??b.updated)-(a.created??a.updated));
 return <section className="watch-panel"><div className="section-header"><div><h2>{kind==='jobs'?'Job matches':'Property matches'} <span className="count-pill">{shown.length}</span></h2><p>From the sources you choose. Newest first, so you can be early. Follow the original link to review the details.</p></div><div className="toolbar-group"><label className="select-control"><span className="sr-only">Filter opportunities</span><select value={filter} onChange={e=>setFilter(e.target.value)}><option value="matches">Matching & available</option><option value="saved">{kind==='jobs'?'My pipeline':'Saved'}</option><option value="all">All discovered</option></select></label>{kind==='jobs'&&fit?.enabled&&<label className="select-control"><span className="sr-only">Sort job matches</span><select value={sort} onChange={e=>setSort(e.target.value)}><option value="newest">Newest first</option><option value="fit">Closest to my profile (AI)</option></select></label>}</div></div>
 {kind==='jobs'&&fit?.enabled&&<p className="field-hint fit-note"><Sparkles size={13} aria-hidden="true"/> AI ordering compares your saved titles and skills with each posting. It is an estimate, not a qualification check, and never hides a job.</p>}
 {compared.length>0&&<div className="comparison-panel"><h3>Compare {compared.length} selected {kind==='jobs'?'jobs':'homes'}</h3><p>Published information only. Missing details need confirmation at the source.</p><button className="btn small" onClick={()=>setSelected([])}>Clear comparison</button><div className="comparison-scroll"><table><thead><tr><th scope="col">Detail</th>{compared.map(i=><th scope="col" key={i.id}><a href={i.url} target="_blank" rel="noreferrer noopener">{i.name}</a></th>)}</tr></thead><tbody>{(kind==='jobs'?['Location','Pay','Employer','Employment','Deadline','First seen']:['Location','Price','Bedrooms','Property type','Published status']).map(label=><tr key={label}><th scope="row">{label}</th>{compared.map(i=>{const j=i.listing as Job,h=i.listing as Home;const values:Record<string,string>={Location:i.listing.location||'Not provided',Pay:kind==='jobs'?payLabel(j):'',Employer:j.company||'Not provided',Employment:j.employment||'Not provided',Deadline:j.expires||'Not provided','First seen':ago(i.created,now)||'Not recorded',Price:h.price!=null?`${h.currency||'Unknown currency'} ${h.price.toLocaleString()}`:'Not provided',Bedrooms:h.bedrooms!=null?String(h.bedrooms):'Not provided','Property type':h.propertyType||'Not provided','Published status':h.status||'Not provided'};return <td key={i.id}>{values[label]}</td>;})}</tr>)}</tbody></table></div></div>}
 {shown.length?<div className="opportunity-grid">{shown.map(i=>{const j=i.listing as Job,h=i.listing as Home,label=fit?.labels[i.url];return <article className="opportunity-card" key={i.id}><div className="result-meta"><span className="status-pill">{'band' in i.match?i.match.band:'Property lead'}</span>{kind==='jobs'&&label&&<span className="status-pill" title="AI estimate"><Sparkles size={11} aria-hidden="true"/> {fitText[label]}</span>}{!i.available&&<span className="status-pill paused">Not present on latest complete source check</span>}</div><h3><a href={i.url} target="_blank" rel="noreferrer noopener">{i.name}<ArrowUpRight size={16}/></a></h3><p className="result-location"><MapPin size={14} aria-hidden="true"/>{i.listing.location||'Location not provided'}{kind==='jobs'&&j.company?` · ${j.company}`:''}</p>
  {i.created&&now>0&&<p className="field-hint"><Clock3 size={12} aria-hidden="true"/> First seen {ago(i.created,now)}{kind==='jobs'&&j.posted?` · posted ${j.posted.slice(0,10)}`:''}{kind==='jobs'&&j.expires?` · closes ${j.expires.slice(0,10)}`:''}</p>}
  {kind==='jobs'&&<p className="result-price">{payLabel(j)}</p>}
  {kind==='housing'&&<p className="result-price">{h.price!==null?`${h.currency||'Currency not given'} ${h.price.toLocaleString()}`:'Price not provided'}{h.bedrooms!==null?` · ${h.bedrooms} bedrooms`:''}{h.status?` · ${h.status}`:''}</p>}
  <ul className="match-reasons">{i.match.reasons.map((r,n)=><li key={n}><Check size={13} aria-hidden="true"/>{r}</li>)}</ul>{i.match.review.length>0&&<details className="review-notes"><summary>What to review</summary><ul>{i.match.review.map((r,n)=><li key={n}>{r}</li>)}</ul></details>}
  {kind==='jobs'&&<ApplicationComposer job={j} profile={profile}/>}
  {kind==='jobs'&&track&&pipeline.includes(i.state)&&<Tracker item={i} track={track}/>}
  <label className="check-label"><input type="checkbox" checked={selected.includes(i.id)} disabled={!selected.includes(i.id)&&selected.length>=3} onChange={e=>setSelected(e.target.checked?[...selected,i.id]:selected.filter(id=>id!==i.id))}/>Compare (up to 3)</label><div className="result-footer"><span>{i.source_name}</span><label><span className="sr-only">Status for {i.name}</span><select aria-label={`Status for ${i.name}`} disabled={pending===i.id} value={i.state} onChange={async e=>{setPending(i.id);try{await update(i.id,e.target.value);}finally{setPending('');}}}><option value="new">New</option><option value="saved">Saved</option>{kind==='jobs'&&<><option value="applied">Applied</option><option value="interview">Interview</option><option value="offer">Offer</option><option value="rejected">Not selected</option></>}<option value="dismissed">Dismissed</option></select></label></div>
 </article>;})}</div>:<div className="empty-state compact"><Bookmark size={26}/><h3>{filter==='saved'?'Keep the promising ones close.':'Your next match starts with a source.'}</h3><p>{filter==='saved'?'Change a result’s status to Saved, Applied or Interview to track it here. Saved jobs with a published deadline get a reminder two days before it closes.':'Add a source below and check it. Structured listings appear here; matching changes on ordinary pages appear in the alert inbox.'}</p></div>}
 </section>;
}
