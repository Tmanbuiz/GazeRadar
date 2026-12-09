import PostalMime from 'postal-mime';
import {listingUrl} from './listing-url.ts';
import {decodeEntities,pageLines,readPage,validUrl} from './monitor.ts';
import {canadianLocation} from './pay.ts';
import {homeFacts} from './home-text.ts';
import {structuredListings} from './structured.ts';
import {textHome} from './home-discovery.ts';
import {matchHome,type Home} from './matching.ts';
import {emptyHousing,jsonValue,defaultOptions,type HousingProfile} from './preferences.ts';
import {storeOpportunity,trimOpportunityHistory} from './opportunities.ts';
import {eventStatement} from './pipeline.ts';
import {carryHistory} from './checker.ts';
import {lineHash} from './monitor.ts';
// Listing alerts by email: each account gets a private plus-address (listings+token@INBOUND_EMAIL_DOMAIN), so one Email Routing
// rule with subaddressing serves every account (catch-all rules exist only on apex domains). People forward the saved-search
// alerts they already receive (REALTOR.ca, Kijiji, rental sites) and GazeRadar reads the listings out of the message.
// Nothing is fetched from the links and the raw email is not stored; only the listing details read from it are kept.
export type InboundEnv={INBOUND_EMAIL_DOMAIN?:string;INBOUND_EMAIL_LOCAL?:string;APP_URL?:string};
export const MAX_EMAIL_BYTES=3000000,DAILY_EMAILS=60,EMAIL_LISTING_LIMIT=30;
const DAY=86400000;
export const inboundDomain=(env:InboundEnv)=>{const d=(env.INBOUND_EMAIL_DOMAIN||'').trim().toLowerCase();return /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(d)?d:null;};
const inboundLocal=(env:InboundEnv)=>{const l=(env.INBOUND_EMAIL_LOCAL||'listings').trim().toLowerCase();return /^[a-z0-9][a-z0-9._-]{0,40}$/.test(l)?l:'listings';};
// The token rides after "+"; a bare token also works where a catch-all rule exists on an apex domain.
export const tokenFrom=(local:string)=>{const plus=local.indexOf('+');return (plus>=0?local.slice(plus+1).split('+')[0]:local).toLowerCase();};
const appBase=(env:InboundEnv)=>{try{return validUrl(env.APP_URL||'https://gazeradar.wiantribe.com').replace(/\/$/,'');}catch{return 'https://gazeradar.wiantribe.com';}};

function newToken():string{
 const alphabet='abcdefghijkmnpqrstuvwxyz23456789',bytes=crypto.getRandomValues(new Uint8Array(14));
 return 'h'+[...bytes].map(b=>alphabet[b%alphabet.length]).join('');
}
export type InboxStatus={address:string|null;domain:string|null;lastReceived:number|null;lastSubject:string|null;confirm:{code:string|null;link:string|null;at:number}|null};
export async function inboxStatus(db:D1Database,env:InboundEnv,owner:string):Promise<InboxStatus>{
 const domain=inboundDomain(env);
 const row=await db.prepare('SELECT token,last_received,last_subject,confirm FROM inbound WHERE owner=?').bind(owner).first<{token:string;last_received:number|null;last_subject:string|null;confirm:string|null}>().catch(()=>null);
 return {address:row&&domain?`${inboundLocal(env)}+${row.token}@${domain}`:null,domain,lastReceived:row?.last_received??null,lastSubject:row?.last_subject??null,confirm:jsonValue(row?.confirm,null)};
}
// Creates the address on first use; rotate=true replaces it (the old address stops working at once).
export async function claimInbox(db:D1Database,env:InboundEnv,owner:string,rotate=false,now=Date.now()):Promise<InboxStatus>{
 if(!inboundDomain(env))throw new Error('Listing-alert email is not set up on this server yet.');
 const token=newToken();
 if(rotate)await db.prepare('INSERT INTO inbound (owner,token,created) VALUES (?,?,?) ON CONFLICT(owner) DO UPDATE SET token=excluded.token,created=excluded.created,confirm=NULL').bind(owner,token,now).run();
 else await db.prepare('INSERT INTO inbound (owner,token,created) VALUES (?,?,?) ON CONFLICT(owner) DO NOTHING').bind(owner,token,now).run();
 return inboxStatus(db,env,owner);
}

// The built-in sources that hold emailed and hand-added listings. They are never fetched or scheduled.
export async function systemWatch(db:D1Database,env:InboundEnv,owner:string,kind:'inbox'|'manual',now=Date.now()):Promise<{id:string;name:string;url:string}>{
 const url=`${appBase(env)}/?view=housing&source=${kind==='inbox'?'email-alerts':'my-listings'}`,name=kind==='inbox'?'Email alerts':'Listings I added';
 const found=await db.prepare('SELECT id,name,url FROM watches WHERE owner=? AND url=?').bind(owner,url).first<{id:string;name:string;url:string}>();
 if(found)return found;
 const id=crypto.randomUUID();
 await db.prepare('INSERT INTO watches (id,owner,name,url,keywords,created,category,interval_hours,next_check,email_enabled,options) VALUES (?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING')
  .bind(id,owner,name,url,'[]',now,'housing',168,32503680000000,1,JSON.stringify({...defaultOptions,[kind]:true})).run();
 return await db.prepare('SELECT id,name,url FROM watches WHERE owner=? AND url=?').bind(owner,url).first<{id:string;name:string;url:string}>()??{id,name,url};
}

// Tracking links often carry the real destination in a query parameter (url=, u=, q=, redirect=…).
export function unwrapLink(href:string):string{
 let current=href;
 for(let i=0;i<3;i++){
  let u:URL;try{u=new URL(current);}catch{return current;}
  const inner=['url','u','q','redirect','redirect_url','redirectUrl','target','dest','destination','link','r'].map(k=>u.searchParams.get(k)).find(v=>v&&/^https?:\/\//i.test(v));
  if(!inner)return current;current=inner;
 }
 return current;
}
const NOT_LISTING=/unsubscribe|preferences|manage[-_ ]?(?:alerts|subscriptions|settings)|privacy|terms|help|support|login|log-in|sign-?in|account|app\.?store|apps\.apple|play\.google|facebook\.com\/(?!marketplace\/item)|twitter|x\.com|instagram|linkedin|youtube|tiktok|mailto:|tel:/i;
const LISTING_URL=/realtor\.ca\/real-estate\/|kijiji\.ca\/v-|rentals\.ca\/|zumper\.com\/(?:apartment-buildings|address)|padmapper\.com\/(?:buildings|apartments)|rew\.ca\/(?:rentals|properties)\/|rentcafe\.com\/apartments\/|facebook\.com\/marketplace\/item\/|zolo\.ca\/|remax\.ca\/|royallepage\.ca\/en\/property\/|century21\.ca\/|exprealty\.ca\/|viewpoint\.ca\/|housesigma\.com\/|point2homes\.com\/|liv\.rent\/|rentfaster\.ca\//i;
const BUTTON=/^(?:view|see|open|more|details|view (?:listing|details|property|home)|see (?:listing|details|more)|learn more|check it out)\b/i;

type Anchor={href:string;text:string;start:number;end:number;img:string|null};
function anchors(html:string):Anchor[]{
 const out:Anchor[]=[],open=/<a\b[^>]{0,3000}>/gi,lower=html.toLowerCase();let m:RegExpExecArray|null;
 while((m=open.exec(html))&&out.length<400){
  const href=/\bhref\s*=\s*["']([^"']{8,3000})["']/i.exec(m[0]);if(!href)continue;
  const close=lower.indexOf('</a>',m.index+m[0].length),end=close<0?m.index+m[0].length:close+4;
  const inner=html.slice(m.index+m[0].length,close<0?m.index+m[0].length:close);
  const img=/<img\b[^>]{0,2000}\bsrc\s*=\s*["'](https:\/\/[^"']{8,1000})["']/i.exec(inner);
  out.push({href:decodeEntities(href[1]).trim(),text:pageLines(`<p>${inner}</p>`).join(' ').slice(0,300),start:m.index,end,img:img?decodeEntities(img[1]):null});
  open.lastIndex=end;
 }
 return out;
}
function emailHome(href:string,title:string,context:string,photo:string|null,now:number):Home|null{
 let url:string;try{url=listingUrl(unwrapLink(href),unwrapLink(href));}catch{return null;}
 const facts=homeFacts(context,now);
 if(!LISTING_URL.test(url)&&facts.price===undefined&&facts.bedrooms===undefined)return null;
 const lines=context.split('\n').map(x=>x.trim()).filter(Boolean),location=facts.address??lines.find(l=>/\b(?:NB|N\.B\.|New Brunswick)\b/.test(l)&&l.length<120)??'';
 const name=title&&!BUTTON.test(title)&&title.length>=6?title:location||lines.find(l=>l.length>=6&&!/\$/.test(l))||'Listing from an alert email';
 const home:Home={url,title:name.slice(0,200),location:location.slice(0,200),price:facts.price??null,currency:facts.price!==undefined&&(canadianLocation(context)||new URL(url).hostname.endsWith('.ca'))?'CAD':'',bedrooms:facts.bedrooms??null,propertyType:'',mode:facts.mode??'unknown',status:'',description:context.slice(0,1500),photos:photo?[photo.slice(0,1000)]:[],openHouse:[],source:'email'};
 const add:Partial<Home>={bathrooms:facts.bathrooms??null,sqft:facts.sqft??null,lotSqft:facts.lotSqft??null,features:facts.features,excluded:facts.excluded,utilities:facts.utilities??null,available:facts.available??null,condoFees:facts.condoFees??null,parkingFee:facts.parkingFee??null};
 for(const [k,v] of Object.entries(add))if(v!==null&&v!==undefined&&!(Array.isArray(v)&&!v.length))(home as Record<string,unknown>)[k]=v;
 return home;
}
export function listingsFromEmail(email:{html?:string|null;text?:string|null},now=Date.now()):Home[]{
 const homes=new Map<string,Home>();
 // Bounded work per message keeps parsing inside Workers CPU limits.
 const html=(email.html||'').slice(0,600000);
 if(html){
  const all=anchors(html).filter(a=>/^https?:\/\//i.test(a.href)&&!NOT_LISTING.test(a.href)&&!NOT_LISTING.test(a.text));
  // Several links usually point at one listing (photo, title, "View"): group them and read the text until the next listing.
  const groups:{key:string;first:Anchor;title:string;img:string|null}[]=[];
  for(const a of all){
   const key=unwrapLink(a.href),last=groups[groups.length-1];
   if(last&&last.key===key){if(!last.title&&a.text&&!BUTTON.test(a.text))last.title=a.text;if(!last.img)last.img=a.img;continue;}
   groups.push({key,first:a,title:a.text&&!BUTTON.test(a.text)?a.text:'',img:a.img});
  }
  for(const [n,g] of groups.slice(0,80).entries()){
   const end=n+1<groups.length?groups[n+1].first.start:Math.min(html.length,g.first.start+6000);
   const context=pageLines(`<div>${html.slice(g.first.start,Math.min(end,g.first.start+8000))}</div>`).join('\n');
   const h=emailHome(g.first.href,g.title,context,g.img,now);
   if(h&&!homes.has(h.url))homes.set(h.url,h);
   if(homes.size>=EMAIL_LISTING_LIMIT)break;
  }
 }else{
  const text=(email.text||'').slice(0,300000);let previous=0;
  for(const m of text.matchAll(/https?:\/\/[^\s<>"')\]]{6,2000}/g)){
   if(NOT_LISTING.test(m[0]))continue;
   const context=text.slice(Math.max(previous,m.index-1200),m.index+m[0].length);previous=m.index+m[0].length;
   const h=emailHome(m[0],'',context,null,now);if(h&&!homes.has(h.url))homes.set(h.url,h);
   if(homes.size>=EMAIL_LISTING_LIMIT)break;
  }
 }
 return [...homes.values()];
}

// Saves listings under the account's built-in source and raises one alert for the ones that match the housing profile.
export async function storeListings(db:D1Database,owner:string,source:{id:string;name:string;url:string},homes:Home[],now=Date.now(),opts:{alertTitle:string;saved?:boolean}){
 if(!homes.length)return {stored:0,matches:0};
 const profile=jsonValue<HousingProfile>((await db.prepare("SELECT content FROM profiles WHERE owner=? AND kind='housing'").bind(owner).first<{content:string}>())?.content,emptyHousing);
 const existing=await db.prepare('SELECT id,url,content FROM opportunities WHERE owner=? AND watch_id=?').bind(owner,source.id).all<{id:string;url:string;content:string}>();
 const byUrl=new Map(existing.results.map(r=>[r.url,r]));
 const statements:D1PreparedStatement[]=[],items:{t:string;h?:string}[]=[],ids:string[]=[];
 for(const h of homes){
  const old=byUrl.get(h.url);if(old)carryHistory(h,jsonValue<Home|null>(old.content,null),now);
  const id=old?.id??crypto.randomUUID();ids.push(id);
  statements.push(storeOpportunity(db,{id:source.id,owner,category:'housing'},h,id,lineHash(JSON.stringify(h)),now));
  const match=matchHome(h,profile,now);
  if(!old&&match.relevant)items.push({t:`New property match: ${h.title}. ${match.reasons.join(' ')}`,h:h.url});
 }
 if(opts.saved)for(const id of ids)statements.push(db.prepare("UPDATE opportunities SET state='saved' WHERE id=? AND owner=? AND state='new'").bind(id,owner));
 statements.push(trimOpportunityHistory(db,owner,source.id));
 if(items.length)statements.push(eventStatement(db,{owner,watchId:source.id,name:source.name,url:source.url,category:'housing',title:opts.alertTitle,kind:'change',items,now}));
 await db.batch(statements);
 return {stored:homes.length,matches:items.length};
}

export type InboundMessage={from:string;to:string;rawSize:number;raw:ReadableStream<Uint8Array>|ArrayBuffer;setReject:(reason:string)=>void};
export async function handleInboundEmail(db:D1Database,env:InboundEnv,message:InboundMessage,now=Date.now()):Promise<{status:string;stored?:number}>{
 const domain=inboundDomain(env),[local,host]=(message.to||'').toLowerCase().split('@');
 const token=tokenFrom(local||'');
 if(!domain||host!==domain||!/^h[a-z0-9]{10,20}$/.test(token)){message.setReject('Unknown address');return {status:'unknown'};}
 const row=await db.prepare('SELECT owner,day_start,day_count FROM inbound WHERE token=?').bind(token).first<{owner:string;day_start:number;day_count:number}>();
 if(!row){message.setReject('Unknown address');return {status:'unknown'};}
 if(message.rawSize>MAX_EMAIL_BYTES){message.setReject('Message too large');return {status:'too-large'};}
 const day=now-now%DAY,count=row.day_start===day?row.day_count:0;
 // Over the daily allowance the message is accepted and ignored, so forwarding rules do not start bouncing.
 if(count>=DAILY_EMAILS)return {status:'capped'};
 await db.prepare('UPDATE inbound SET day_start=?,day_count=? WHERE owner=?').bind(day,count+1,row.owner).run();
 const raw=message.raw instanceof ArrayBuffer?message.raw:await new Response(message.raw).arrayBuffer();
 const email=await PostalMime.parse(raw);
 const subject=(email.subject||'').slice(0,150),from=(email.from&&'address' in email.from?email.from.address||'':message.from||'').toLowerCase();
 // Gmail asks the forwarding address to confirm. Show the code and link to the account owner instead of losing it.
 if(/forwarding-noreply@google\.com$/.test(from)||/forwarding confirmation/i.test(subject)){
  const body=`${subject}\n${email.text||''}\n${pageLines(email.html||'').join('\n')}`;
  const code=/\b(\d{9})\b/.exec(body)?.[1]??null,link=/https:\/\/(?:mail-settings|mail)\.google\.com\/[^\s"'<>]{10,600}/.exec(body)?.[0]??null;
  await db.prepare('UPDATE inbound SET confirm=?,last_received=?,last_subject=? WHERE owner=?').bind(JSON.stringify({code,link,at:now}),now,subject,row.owner).run();
  return {status:'confirmation'};
 }
 const homes=listingsFromEmail(email,now);
 await db.prepare('UPDATE inbound SET last_received=?,last_subject=? WHERE owner=?').bind(now,subject||'(no subject)',row.owner).run();
 if(!homes.length)return {status:'no-listings',stored:0};
 const source=await systemWatch(db,env,row.owner,'inbox',now);
 const result=await storeListings(db,row.owner,source,homes,now,{alertTitle:'New listings from your email alerts'});
 return {status:'stored',stored:result.stored};
}

// "Add a listing": a link, the listing's text, or both. The link is read once when possible; blocked sites still save with the text.
export async function addManualListing(db:D1Database,env:InboundEnv,owner:string,input:{url?:unknown;text?:unknown},f:typeof fetch=fetch,now=Date.now()):Promise<Home>{
 const rawUrl=typeof input.url==='string'?input.url.trim():'',text=typeof input.text==='string'?input.text.slice(0,20000):'';
 if(!rawUrl&&text.trim().length<20)throw new Error('Paste a listing link or the listing text.');
 let home:Home|null=null,url='';
 if(rawUrl){url=listingUrl(unwrapLink(rawUrl),unwrapLink(rawUrl));
  try{const page=await readPage(url,f,true);home=structuredListings(page.html,page.url).homes[0]??textHome(page);if(home)home.url=url;}catch{/* blocked or login-only page: keep the link and any pasted text */}
 }
 if(text.trim()){
  const fromText=emailHome(url||`${appBase(env)}/?view=housing&listing=${lineHash(text).slice(0,16)}`,'',text,null,now)??null;
  if(fromText&&!home)home=fromText;
  else if(fromText&&home)for(const [k,v] of Object.entries(fromText))if(v!==null&&v!==''&&(home as Record<string,unknown>)[k]==null)(home as Record<string,unknown>)[k]=v;
 }
 if(!home){
  if(!url)throw new Error('Couldn’t find a price or bedrooms in that text. Add the link too, or paste more of the listing.');
  const u=new URL(url);home={url,title:`Listing on ${u.hostname.replace(/^www\./,'')}`,location:'',price:null,currency:'',bedrooms:null,propertyType:'',mode:'unknown',status:'',description:'',photos:[],openHouse:[]};
 }
 home.source='manual';
 const source=await systemWatch(db,env,owner,'manual',now);
 await storeListings(db,owner,source,[home],now,{alertTitle:'Listing added',saved:true});
 return home;
}
