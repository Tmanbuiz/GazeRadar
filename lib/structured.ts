import {listingUrl} from './listing-url.ts';
import {decodeEntities,pageLines} from './monitor.ts';
import {canadianLocation,textPay} from './pay.ts';
import type {Home,HomeUnit,Job} from './matching.ts';
import {homeFacts,type HomeFacts} from './home-text.ts';
type Obj=Record<string,unknown>;
const object=(x:unknown):Obj=>x&&typeof x==='object'&&!Array.isArray(x)?x as Obj:{};
const str=(x:unknown,max=12000)=>typeof x==='string'?x.trim().slice(0,max):'';
const num=(x:unknown):number|null=>{if(x===null||x===undefined||x==='')return null;const n=Number(x);return Number.isFinite(n)&&n>=0?n:null;};
const list=(x:unknown):unknown[]=>Array.isArray(x)?x:x?[x]:[];
function url(x:unknown,base:string):string {try{return listingUrl(str(x,2000),base);}catch{return base;}}
function address(x:unknown):string {if(typeof x==='string')return str(x,300);const a=object(x);return [...new Set(['streetAddress','addressLocality','addressRegion','postalCode','addressCountry'].map(k=>typeof a[k]==='string'?str(a[k],100):str(object(a[k]).name,100)).filter(Boolean))].join(', ');}
const text=(x:unknown)=>pageLines(`<p>${str(x)}</p>`).join('\n');
function kind(x:Obj):string[]{return list(x['@type']).filter(t=>typeof t==='string') as string[];}
// Single forward pass: nested lazy regex quantifiers backtrack badly on pages with many unclosed <script> tags.
function ldJsonBlocks(html:string):string[]{
 const out:string[]=[],open=/<script\b[^>]{0,1000}>/gi,close=/<\/script>/gi;let m:RegExpExecArray|null;
 while((m=open.exec(html))){
  if(!/\btype\s*=\s*["']application\/ld\+json["']/i.test(m[0]))continue;
  close.lastIndex=m.index+m[0].length;const c=close.exec(html);if(!c)break;
  out.push(html.slice(m.index+m[0].length,c.index));open.lastIndex=c.index+c[0].length;
 }
 return out;
}
export function structuredListings(html:string,base:string):{jobs:Job[];homes:Home[];truncated:boolean} {
 const nodes:Obj[]=[];let visited=0,capped=false;
 function walk(v:unknown,depth=0){if(depth>12||visited++>4000){capped=true;return;}if(Array.isArray(v)){if(v.length>200)capped=true;for(const x of v.slice(0,200))walk(x,depth+1);return;}if(!v||typeof v!=='object')return;const o=object(v);if(o['@type'])nodes.push(o);for(const [k,x]of Object.entries(o))if(k!=='description')walk(x,depth+1);}
 for(const block of ldJsonBlocks(html)){try{walk(JSON.parse(block));}catch{}}
 // Nodes described by an enclosing listing, offer or building are read through their parent, not on their own.
 const nested=new Set(nodes.flatMap(o=>{const t=kind(o);return t.includes('RealEstateListing')?[object(o.about),object(o.mainEntity)]:t.includes('Offer')?[object(o.itemOffered)]:t.some(x=>COMPLEX.includes(x))?[...list(o.containsPlace),...list(o.accommodationFloorPlan)].map(object):[];}));
 const jobs:Job[]=[],homes:Home[]=[];
 for(const o of nodes){
  const types=kind(o);
  if(types.includes('JobPosting')){
   const s=object(o.baseSalary),v=object(s.value);
   const loc=list(o.jobLocation).map(x=>address(object(x).address)).filter(Boolean).join('; ');
   const job:Job={url:url(o.url??o['@id'],base),title:str(o.title,200)||'Job posting',company:str(object(o.hiringOrganization).name,200),location:loc,description:text(o.description),employment:list(o.employmentType).map(x=>str(x,100)).join(', '),remote:list(o.jobLocationType).some(x=>String(x).toUpperCase()==='TELECOMMUTE'),salary:num(v.minValue??v.value??s.value),salaryUnit:str(v.unitText,20).toUpperCase(),currency:str(s.currency,10).toUpperCase(),expires:str(o.validThrough,50)||null};
   const max=num(v.maxValue);if(max!==null&&job.salary!==null&&max>job.salary)job.salaryMax=max;
   if(job.salary===null)withTextPay(job);
   const posted=str(o.datePosted,50);if(posted)job.posted=posted;
   jobs.push(job);
  }
  if(nested.has(o))continue;
  if(types.some(t=>HOME_TYPES.includes(t))){const h=homeFrom(o,base);if(h)homes.push(h);}
  else if(types.includes('Offer')&&HOME_TYPES.some(t=>kind(object(o.itemOffered)).includes(t))){const h=homeFrom(object(o.itemOffered),base,o);if(h)homes.push(h);}
 }
 // One result per actual destination. Nested residences often repeat the enclosing listing.
 const unique=<T extends {url:string}>(rows:T[])=>{const result=new Map<string,T>();for(const r of rows)if(!result.has(r.url))result.set(r.url,r);return [...result.values()].slice(0,100);};
 return {jobs:unique(jobs),homes:unique(homes),truncated:capped||jobs.length>100||homes.length>100};
}

const HOME_TYPES=['RealEstateListing','SingleFamilyResidence','Apartment','House','Residence','Accommodation','ApartmentComplex','GatedResidenceCommunity','Suite'];
const COMPLEX=['ApartmentComplex','GatedResidenceCommunity'];
function floorSqft(x:unknown):number|null{
 const q=object(x),v=num(q.value??(typeof x==='number'||typeof x==='string'?x:null));if(v===null)return null;
 const unit=`${str(q.unitCode,20)} ${str(q.unitText,40)}`.toLowerCase();
 const sqft=/mtk|m2|m²|square met/.test(unit)?Math.round(v*10.7639):Math.round(v);
 return sqft>=100&&sqft<=50000?sqft:null;
}
function bathroomsOf(x:Obj):number|null{
 const total=num(x.numberOfBathroomsTotal);if(total!==null)return total;
 const full=num(x.numberOfFullBathrooms),part=num(x.numberOfPartialBathrooms);
 return full===null&&part===null?null:(full??0)+0.5*(part??0);
}
function unitOf(x:Obj):HomeUnit{
 const offer=object(list(x.offers)[0]);
 return {name:str(x.name,80),bedrooms:num(x.numberOfBedrooms??x.numberOfRooms),bathrooms:bathroomsOf(x),sqft:floorSqft(x.floorSize),price:num(offer.price??offer.lowPrice??x.price)};
}
function homeFrom(o:Obj,base:string,offerNode?:Obj):Home|null{
 const types=kind(o),about=object(o.about??o.mainEntity),residence=Object.keys(about).length?about:o;
 const offers=offerNode??object(list(o.offers??residence.offers)[0]),spec=object(list(offers.priceSpecification)[0]);
 const rawStatus=str(offers.availability,100).split('/').pop()||str(o.status,100);
 const monthly=/^(MON|month)/i.test(str(spec.unitCode,10)||str(spec.unitText,20))||/month/i.test(str(spec.referenceQuantity&&object(spec.referenceQuantity).unitText,20));
 let mode:Home['mode']=/Lease|Rent/i.test(str(offers.businessFunction)||str(o['@type']))||monthly?'rent':/Sell|Sale/i.test(str(offers.businessFunction))?'buy':'unknown';
 const ph=list(o.image??residence.image).map(x=>typeof x==='string'?x:object(x).url).filter(x=>typeof x==='string'&&x.startsWith('https://')).map(x=>str(x,1000)).slice(0,100).sort();
 const openHouse=list(o.event??o.events).filter(x=>/open.?house/i.test(str(object(x).name))).map(x=>`${str(object(x).name,100)} ${str(object(x).startDate,80)} ${str(object(x).endDate,80)}`).sort();
 const location=address(residence.address??o.address),description=text(o.description??residence.description);
 let price=num(offers.price??offers.lowPrice??spec.price??o.price);
 const units=types.some(t=>COMPLEX.includes(t))||kind(residence).some(t=>COMPLEX.includes(t))?[...list(residence.containsPlace),...list(residence.accommodationFloorPlan)].map(object).map(unitOf).filter(u=>u.bedrooms!==null||u.price!==null).slice(0,12):[];
 if(price===null&&units.some(u=>u.price!==null))price=Math.min(...units.filter(u=>u.price!==null).map(u=>u.price!));
 const facts:HomeFacts=homeFacts(`${str(o.name??residence.name,300)}\n${description}`);
 if(mode==='unknown'&&facts.mode)mode=facts.mode;
 if(price===null&&facts.price!==undefined&&(!facts.mode||facts.mode===mode||mode==='unknown'))price=facts.price;
 const pets=residence.petsAllowed??o.petsAllowed,amenities=list(residence.amenityFeature??o.amenityFeature).map(x=>{const a=object(x);return a.value===false?'':str(a.name??x,80);}).filter(Boolean).join('. ');
 const extra=homeFacts(amenities);
 const features=[...new Set([...facts.features,...extra.features,...(pets===true||/^(true|yes)$/i.test(str(pets))?['pets allowed']:[])])];
 const excluded=[...new Set([...facts.excluded,...extra.excluded,...(pets===false||/^(false|no)$/i.test(str(pets))?['pets allowed']:[])])].filter(f=>!features.includes(f)||f==='pets allowed'&&(pets===false||/^(false|no)$/i.test(str(pets))));
 // Coordinates can be negative (western longitudes), unlike prices and room counts.
 const coord=(x:unknown)=>{if(x===null||x===undefined||x==='')return null;const n=Number(x);return Number.isFinite(n)?n:null;};
 const geo=object(residence.geo??o.geo),lat=coord(geo.latitude),lon=coord(geo.longitude);
 let currency=str(offers.priceCurrency??spec.priceCurrency,10).toUpperCase();
 if(!currency&&price!==null&&canadianLocation(location||base))currency='CAD';
 const available=str(offers.availabilityStarts??o.availabilityStarts,30).slice(0,10)||facts.available||null;
 const home:Home={url:url(o.url??residence.url??offerNode?.url??o['@id']??offerNode?.['@id'],base),title:str(o.name??residence.name,200)||location||'Property listing',location,price,currency,bedrooms:num(residence.numberOfBedrooms??o.numberOfBedrooms)??(units.length?null:facts.bedrooms??null),propertyType:kind(residence).join(', '),mode,status:rawStatus,description,photos:ph,openHouse};
 const bathrooms=bathroomsOf(residence)??(units.length?null:facts.bathrooms??null),sqft=floorSqft(residence.floorSize??o.floorSize)??(units.length?null:facts.sqft??null);
 // Only fields with a value are added, so listings read before this parser keep the same stored fingerprint shape.
 const add:Partial<Home>={bathrooms,sqft,lotSqft:facts.lotSqft??null,features,excluded,utilities:facts.utilities??null,available,condoFees:facts.condoFees??null,parkingFee:facts.parkingFee??null,lat:lat!==null&&Math.abs(lat)<=90?lat:null,lon:lon!==null&&Math.abs(lon)<=180?lon:null,units};
 for(const [k,v] of Object.entries(add))if(v!==null&&v!==undefined&&!(Array.isArray(v)&&!v.length))(home as Record<string,unknown>)[k]=v;
 return home;
}

// Postings that publish pay only in their text (common for Canadian public employers).
function withTextPay(job:Job){
 const p=textPay(job.description,job.location);if(!p)return;
 job.salary=p.min;job.salaryUnit=p.unit;job.currency=p.currency;job.paySource='text';if(p.max)job.salaryMax=p.max;
}

// Microdata / RDFa fallback for single posting pages without JSON-LD (for example some government job boards).
// One posting per page; property values come from content="" or the element's own text.
const MARKER=/(itemtype\s*=\s*["']https?:\/\/schema\.org\/JobPosting["']|typeof\s*=\s*["'][^"']{0,100}\bJobPosting\b)/i;
export function microdataJobs(html:string,base:string,lines:string[]=[]):Job[] {
 const page=html.slice(0,1500000);if(!MARKER.test(page))return [];
 const props=new Map<string,string>(),attr=/\b(?:itemprop|property)\s*=\s*["']([^"']{1,80})["']/gi;let m:RegExpExecArray|null,org=false,seen=0;
 while((m=attr.exec(page))&&seen++<3000){
  const name=(m[1].trim().split(/\s+/)[0].split(':').pop()||'').toLowerCase();if(!name)continue;
  const start=page.lastIndexOf('<',m.index),end=page.indexOf('>',m.index);if(start<0||end<0||end-start>2000)continue;
  const tag=page.slice(start,end+1),content=/\bcontent\s*=\s*["']([^"']{0,2000})["']/i.exec(tag);
  const next=page.indexOf('<',end+1),value=decodeEntities(content?content[1]:page.slice(end+1,next<0?end+1:Math.min(next,end+2001))).replace(/\s+/g,' ').trim();
  if(name==='hiringorganization'){org=true;continue;}
  if(name==='name'){if(org&&value&&!props.has('company')){props.set('company',value);org=false;}continue;}
  if(value&&!props.has(name))props.set(name,value);
 }
 const title=(props.get('title')||'').slice(0,200);if(!title)return [];
 const location=[props.get('addresslocality'),props.get('addressregion')].filter(Boolean).join(', ').slice(0,300);
 const amount=(k:string)=>{const v=props.get(k);if(!v)return null;const n=Number(v.replace(/[$,\s]/g,''));return Number.isFinite(n)&&n>0?n:null;};
 const salary=amount('minvalue')??amount('value'),max=amount('maxvalue'),currency=(props.get('currency')||props.get('salarycurrency')||'').toUpperCase().slice(0,10);
 let job:Job;
 try{job={url:listingUrl(base,base),title,company:(props.get('company')||'').slice(0,200),location,description:lines.slice(0,300).join('\n').slice(0,12000),employment:(props.get('employmenttype')||'').slice(0,100),remote:/telecommute/i.test(props.get('joblocationtype')||''),salary,salaryUnit:(props.get('unittext')||'').toUpperCase().slice(0,20),currency:currency||(salary!==null&&canadianLocation(location)?'CAD':''),expires:(props.get('validthrough')||'').slice(0,50)||null};}catch{return [];}
 if(max!==null&&salary!==null&&max>salary)job.salaryMax=max;
 if(job.salary===null)withTextPay(job);
 const posted=(props.get('dateposted')||'').slice(0,50);if(posted)job.posted=posted;
 return [job];
}

export function propertyChanges(previous:Home,next:Home,options:{price:boolean;status:boolean;details:boolean;photos:boolean;openHouse:boolean}):string[] {
 const out:string[]=[];
 if(options.price&&previous.price!==null&&next.price!==null&&previous.currency===next.currency&&previous.price!==next.price)out.push(`Price ${next.price<previous.price?'reduced':'increased'}: ${previous.currency||'currency unspecified'} ${previous.price.toLocaleString('en-CA')} → ${next.price.toLocaleString('en-CA')}.`);
 if(options.status&&previous.status&&next.status&&previous.status!==next.status)out.push(`Published listing status changed: ${previous.status} → ${next.status}.`);
 if(options.details&&previous.description!==next.description)out.push('Listing description changed. Review the original listing.');
 if(options.details&&previous.bedrooms!==null&&next.bedrooms!==null&&previous.bedrooms!==next.bedrooms)out.push(`Bedroom count changed: ${previous.bedrooms} → ${next.bedrooms}.`);
 if(options.photos&&JSON.stringify(previous.photos)!==JSON.stringify(next.photos))out.push('The listing’s photo links changed.');
 if(options.openHouse&&JSON.stringify(previous.openHouse)!==JSON.stringify(next.openHouse))out.push(`Open-house details changed: ${next.openHouse.join('; ')||'no open-house details currently published'}.`);
 return out;
}
