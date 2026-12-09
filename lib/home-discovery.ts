import type {Link} from './monitor.ts';
import {decodeEntities} from './monitor.ts';
import {canadianLocation} from './pay.ts';
import {homeFacts} from './home-text.ts';
import type {Home} from './matching.ts';
// Property-manager and rental pages often list units as links without structured data. GazeRadar opens a few of those
// listing pages and reads each one, the same way linked job postings are read.
// Same budget as linked job pages: a scheduled run checks several sources and Workers limit subrequests per run.
export const LINKED_HOME_LIMIT=3;
const DETAIL=/\/(?:listings?|property|properties|rentals?|apartments?|units?|homes?|houses?|for-rent|for-sale|suites?|buildings?|residences?|floor-?plans?|available-units?)\/[^/?#]{2,}/i;
const SLUG=/-(?:for-rent|for-sale|bedroom|bed|apartment|townhouse|house|unit|condo)\b|\/\d{4,}(?:[/-]|$)/i;
const SKIP=/\/(?:about|contact|blog|news|careers?|jobs|login|log-in|sign-?in|register|account|privacy|terms|faq|search|map|tags?|category|categories|page|feed|wp-|cart|checkout|apply|application|resident|portal|payment|maintenance)(?:[/?#]|$)|\.(?:pdf|jpe?g|png|gif|webp|svg|docx?|xlsx?)(?:$|\?)/i;

export function homeCandidates(links:Link[],base:string):string[]{
 const b=new URL(base),host=b.hostname.replace(/^www\./,''),out=new Set<string>();
 for(const l of links){
  let u:URL;try{u=new URL(l.href,base);}catch{continue;}
  if(u.protocol!=='https:'||u.hostname.replace(/^www\./,'')!==host)continue;
  u.hash='';const path=u.pathname;
  if(u.toString()===b.toString()||path==='/'||SKIP.test(path))continue;
  if(DETAIL.test(path)||SLUG.test(path))out.add(u.toString());
  if(out.size>=LINKED_HOME_LIMIT*3)break;
 }
 return [...out];
}

const meta=(html:string,name:string)=>{
 const m=new RegExp(`<meta[^>]{0,200}(?:property|name)=["']${name}["'][^>]{0,400}content=["']([^"']{1,1000})["']|<meta[^>]{0,200}content=["']([^"']{1,1000})["'][^>]{0,200}(?:property|name)=["']${name}["']`,'i').exec(html.slice(0,300000));
 return m?decodeEntities(m[1]??m[2]).trim():'';
};

// One listing per page, read from its visible text. Pages that show many prices are lists, not a single listing.
export function textHome(page:{lines:string[];url:string;html?:string}):Home|null{
 const body=page.lines.join('\n'),facts=homeFacts(body);
 if(facts.price===undefined||facts.bedrooms===undefined&&facts.sqft===undefined)return null;
 // A page with several prices or several bedroom counts lists more than one home; leave it to page-text alerts.
 const sample=body.slice(0,60000);
 const prices=new Set([...sample.matchAll(/\$\s?(\d{1,3}(?:,\d{3})+|\d{3,8})/g)].map(m=>m[1].replace(/,/g,'')));
 const rooms=new Set([...sample.matchAll(/\b(\d{1,2}|one|two|three|four|five|six)[ -]?(?:bed(?:room)?s?|bdrms?|bds?|br)\b/gi)].map(m=>m[1].toLowerCase()));
 if(prices.size>2||rooms.size>1)return null;
 const html=page.html??'',titleTag=/<title[^>]{0,200}>([^<]{1,300})<\/title>/i.exec(html.slice(0,100000));
 const title=(meta(html,'og:title')||(titleTag?decodeEntities(titleTag[1]).trim():'')||facts.address||page.lines[0]||'Property listing').slice(0,200);
 const photo=meta(html,'og:image');
 const location=facts.address??'';
 const home:Home={url:page.url,title,location,price:facts.price,currency:canadianLocation(`${location} ${body.slice(0,4000)}`)||new URL(page.url).hostname.endsWith('.ca')?'CAD':'',bedrooms:facts.bedrooms??null,propertyType:'',mode:facts.mode??'unknown',status:'',description:body.slice(0,4000),photos:photo.startsWith('https://')?[photo.slice(0,1000)]:[],openHouse:[]};
 const add:Partial<Home>={bathrooms:facts.bathrooms??null,sqft:facts.sqft??null,lotSqft:facts.lotSqft??null,features:facts.features,excluded:facts.excluded,utilities:facts.utilities??null,available:facts.available??null,condoFees:facts.condoFees??null,parkingFee:facts.parkingFee??null};
 for(const [k,v] of Object.entries(add))if(v!==null&&v!==undefined&&!(Array.isArray(v)&&!v.length))(home as Record<string,unknown>)[k]=v;
 return home;
}
