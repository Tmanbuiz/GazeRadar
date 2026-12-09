// Official public job-board feeds. Each provider is a fixed, documented endpoint derived
// from the employer's board URL; the monitor never proxies arbitrary JSON destinations.
import {decodeEntities,pageLines,validUrl} from './monitor.ts';
import {structuredPay,textPay,type Pay} from './pay.ts';
import type {Job} from './matching.ts';

export const providers=['greenhouse','lever','ashby','recruitee','smartrecruiters','workable','workday','personio'] as const;
export type Provider=typeof providers[number];
export const providerNames:Record<Provider,string>={greenhouse:'Greenhouse',lever:'Lever',ashby:'Ashby',recruitee:'Recruitee',smartrecruiters:'SmartRecruiters',workable:'Workable',workday:'Workday',personio:'Personio'};
export type Feed={provider:Provider;board:string;careers:string;api:string;format:'json'|'xml'};
export const FEED_LIMIT=100;

const SLUG=/^[a-z0-9][a-z0-9_.-]{0,99}$/i;
const enc=encodeURIComponent;
function parse(input:string):URL|null{try{return new URL(validUrl(input));}catch{return null;}}

// Accepts the employer's public board URL (not a single job page).
export function detectFeed(input:string):Feed|null {
 const u=parse(input);if(!u)return null;
 const host=u.hostname.toLowerCase(),parts=u.pathname.split('/').filter(Boolean),one=parts.length===1&&SLUG.test(parts[0])?parts[0]:'';
 if(host==='boards.greenhouse.io'||host==='job-boards.greenhouse.io'){
  const token=one||(parts[0]==='embed'?u.searchParams.get('for')||'':'');
  if(token&&SLUG.test(token))return {provider:'greenhouse',board:token,format:'json',careers:`https://${host}/${token}`,api:`https://boards-api.greenhouse.io/v1/boards/${enc(token)}/jobs?content=true`};
 }
 if((host==='jobs.lever.co'||host==='jobs.eu.lever.co')&&one)return {provider:'lever',board:one,format:'json',careers:`https://${host}/${one}`,api:`https://${host==='jobs.eu.lever.co'?'api.eu.lever.co':'api.lever.co'}/v0/postings/${enc(one)}?mode=json&limit=${FEED_LIMIT}`};
 if(host==='jobs.ashbyhq.com'&&one)return {provider:'ashby',board:one,format:'json',careers:`https://jobs.ashbyhq.com/${one}`,api:`https://api.ashbyhq.com/posting-api/job-board/${enc(one)}?includeCompensation=true`};
 let m=/^([a-z0-9][a-z0-9-]{0,62})\.recruitee\.com$/.exec(host);
 if(m&&!parts.length)return {provider:'recruitee',board:m[1],format:'json',careers:`https://${m[1]}.recruitee.com/`,api:`https://${m[1]}.recruitee.com/api/offers/`};
 if((host==='jobs.smartrecruiters.com'||host==='careers.smartrecruiters.com')&&one)return {provider:'smartrecruiters',board:one,format:'json',careers:`https://jobs.smartrecruiters.com/${one}`,api:`https://api.smartrecruiters.com/v1/companies/${enc(one)}/postings?limit=${FEED_LIMIT}`};
 if(host==='apply.workable.com'&&one&&!['j','api'].includes(one))return {provider:'workable',board:one,format:'json',careers:`https://apply.workable.com/${one}/`,api:`https://apply.workable.com/api/v1/widget/accounts/${enc(one)}?details=true`};
 m=/^([a-z0-9][a-z0-9-]{0,62})\.(wd\d{1,3})\.myworkdayjobs\.com$/.exec(host);
 if(m){
  const rest=/^[a-z]{2}(-[A-Z]{2})?$/.test(parts[0]??'')?parts.slice(1):parts;
  if(rest.length===1&&/^[A-Za-z0-9_-]{1,100}$/.test(rest[0]))return {provider:'workday',board:`${m[1]}/${rest[0]}`,format:'json',careers:`https://${host}/${rest[0]}`,api:`https://${host}/wday/cxs/${m[1]}/${rest[0]}/jobs`};
 }
 m=/^([a-z0-9][a-z0-9-]{0,62})\.jobs\.personio\.(de|com)$/.exec(host);
 if(m&&!parts.length)return {provider:'personio',board:m[1],format:'xml',careers:`https://${m[1]}.jobs.personio.de/`,api:`https://${m[1]}.jobs.personio.de/xml?language=en`};
 return null;
}

// Maps a link to a posting or board (as found on an employer's careers page) to the board URL.
export function boardUrl(href:string):string|null {
 const u=parse(href);if(!u)return null;
 const host=u.hostname.toLowerCase(),p=u.pathname.split('/').filter(Boolean);
 if(host==='boards.greenhouse.io'||host==='job-boards.greenhouse.io'){
  if(p[0]==='embed')return u.searchParams.get('for')?`https://${host}/${u.searchParams.get('for')}`:null;
  return p[0]?`https://${host}/${p[0]}`:null;
 }
 if(['jobs.lever.co','jobs.eu.lever.co','jobs.ashbyhq.com','jobs.smartrecruiters.com','careers.smartrecruiters.com'].includes(host))return p[0]?`https://${host}/${p[0]}`:null;
 if(host==='apply.workable.com')return p[0]&&!['j','api'].includes(p[0])?`https://${host}/${p[0]}/`:null;
 if(/\.recruitee\.com$/.test(host)||/\.jobs\.personio\.(de|com)$/.test(host))return `https://${host}/`;
 if(/\.wd\d{1,3}\.myworkdayjobs\.com$/.test(host)){const rest=/^[a-z]{2}(-[A-Z]{2})?$/.test(p[0]??'')?p.slice(1):p;return rest[0]&&rest[0]!=='wday'?`https://${host}/${rest[0]}`:null;}
 return null;
}

const ATS_URL=/https:\/\/[a-z0-9.-]{1,100}\.(?:greenhouse\.io|lever\.co|ashbyhq\.com|recruitee\.com|smartrecruiters\.com|workable\.com|myworkdayjobs\.com|personio\.(?:de|com))\/[^\s"'<>)\\]{0,300}/gi;
// Official boards referenced by a careers page, including embedded board scripts.
export function linkedFeeds(html:string,hrefs:string[]=[]):Feed[] {
 const found=new Map<string,Feed>();
 const candidates=[...hrefs,...(html.slice(0,1000000).match(ATS_URL)??[]).slice(0,400)];
 for(const raw of candidates){
  const board=boardUrl(decodeEntities(raw));const feed=board?detectFeed(board):null;
  if(feed&&!found.has(feed.api))found.set(feed.api,feed);
  if(found.size>=3)break;
 }
 return [...found.values()];
}

// Workday answers search requests only; one page holds at most 20 postings.
export const WORKDAY_PAGE=20,WORKDAY_PAGES=4;
export function feedRequest(feed:Feed,page=0):{url:string;init:RequestInit} {
 const headers:Record<string,string>={accept:feed.format==='xml'?'application/xml,text/xml':'application/json'};
 if(feed.provider==='workday')return {url:feed.api,init:{method:'POST',headers:{...headers,'content-type':'application/json'},body:JSON.stringify({appliedFacets:{},limit:WORKDAY_PAGE,offset:page*WORKDAY_PAGE,searchText:''})}};
 return {url:feed.api,init:{headers}};
}

type Row=Record<string,unknown>;
const obj=(x:unknown):Row=>x&&typeof x==='object'&&!Array.isArray(x)?x as Row:{};
const arr=(x:unknown):unknown[]=>Array.isArray(x)?x:[];
const str=(x:unknown,max=12000)=>typeof x==='string'?x.trim().slice(0,max):typeof x==='number'?String(x):'';
const html=(x:unknown)=>{const s=str(x,60000);return pageLines(`<p>${/&lt;[a-z/!]/i.test(s)?decodeEntities(s):s}</p>`).join('\n').slice(0,12000);};
function link(x:unknown):string|null{try{return validUrl(str(x,2000));}catch{return null;}}
const list=(...parts:unknown[])=>[...new Set(parts.map(p=>str(p,200)).filter(Boolean))].join(', ');
function date(x:unknown):string|null{
 if(typeof x==='number'&&Number.isFinite(x)&&x>0)return new Date(x).toISOString();
 const s=str(x,60);return s&&Number.isFinite(Date.parse(s))?s:null;
}
function record(base:{url:string;title:string;company?:string;location:string;description:string;employment?:string;remote:boolean;pay?:Pay|null;posted?:string|null}):Job {
 const pay=base.pay??textPay(base.description,base.location),fromText=!base.pay&&!!pay;
 const job:Job={url:base.url,title:base.title.slice(0,200)||'Job posting',company:(base.company??'').slice(0,200),location:base.location.slice(0,300),description:base.description,employment:(base.employment??'').slice(0,100),remote:base.remote,salary:pay?.min??null,salaryUnit:pay?.unit??'',currency:pay?.currency??'',expires:null};
 if(pay?.max)job.salaryMax=pay.max;
 if(fromText)job.paySource='text';
 if(base.posted)job.posted=base.posted;
 return job;
}

// Personio publishes XML. A tolerant forward scan; no DOM is available in Workers.
function xmlText(block:string,name:string):string[] {
 const out:string[]=[],open=`<${name}>`,close=`</${name}>`;let i=0;
 for(;;){
  const s=block.indexOf(open,i);if(s<0)break;const e=block.indexOf(close,s+open.length);if(e<0)break;
  const inner=block.slice(s+open.length,e).trim(),cdata=/^<!\[CDATA\[([\s\S]*)\]\]>$/.exec(inner);
  out.push(cdata?cdata[1]:decodeEntities(inner));i=e+close.length;if(out.length>=50)break;
 }
 return out;
}

// A wrong payload shape means the provider changed or the board is not readable;
// an empty list in the right shape is a legitimate board with no openings.
export function validFeed(feed:Feed,payload:unknown):boolean {
 const p=obj(payload);
 switch(feed.provider){
 case 'lever':return Array.isArray(payload);
 case 'recruitee':return Array.isArray(p.offers);
 case 'smartrecruiters':return Array.isArray(p.content);
 case 'workday':return Array.isArray(p.jobPostings);
 case 'personio':return typeof payload==='string'&&/<workzag-jobs[\s>]|<workzag-jobs\/>/.test(payload.slice(0,4000));
 default:return Array.isArray(p.jobs);
 }
}

export function parseFeed(feed:Feed,payload:unknown):{jobs:Job[];total:number} {
 const jobs:Job[]=[];let rows:unknown[]=[],total=0;
 const add=(j:Job|null)=>{if(j&&jobs.length<FEED_LIMIT)jobs.push(j);};
 switch(feed.provider){
 case 'greenhouse':rows=arr(obj(payload).jobs);for(const r of rows.map(obj)){const url=link(r.absolute_url);if(!url)continue;const location=str(obj(r.location).name,300);add(record({url,title:str(r.title,200),company:str(r.company_name,200),location,description:html(r.content),remote:/\bremote\b/i.test(location),posted:date(r.first_published)}));}break;
 case 'lever':rows=arr(payload);for(const r of rows.map(obj)){const url=link(r.hostedUrl);if(!url)continue;const c=obj(r.categories),location=str(c.location,300),range=obj(r.salaryRange);add(record({url,title:str(r.text,200),company:str(c.team,200),location,description:html(r.descriptionPlain??r.description),employment:str(c.commitment,100),remote:r.workplaceType==='remote'||/\bremote\b/i.test(location),pay:structuredPay(range.min,range.max,range.interval,range.currency,location),posted:date(r.createdAt)}));}break;
 case 'ashby':rows=arr(obj(payload).jobs);for(const r of rows.map(obj)){if(r.isListed===false)continue;const url=link(r.jobUrl);if(!url)continue;const a=obj(obj(r.address).postalAddress),location=list(r.location,a.addressRegion,a.addressCountry),salary=arr(obj(r.compensation).summaryComponents).map(obj).find(x=>x.compensationType==='Salary');add(record({url,title:str(r.title,200),location,description:html(r.descriptionPlain??r.descriptionHtml),employment:str(r.employmentType,100),remote:r.isRemote===true||r.workplaceType==='Remote',pay:salary?structuredPay(salary.minValue,salary.maxValue,salary.interval,salary.currencyCode,location):null,posted:date(r.publishedAt)}));}break;
 case 'recruitee':rows=arr(obj(payload).offers);for(const r of rows.map(obj)){const url=link(r.careers_url);if(!url)continue;const location=str(r.location,300)||list(r.city,r.state_name,r.country),s=obj(r.salary);add(record({url,title:str(r.title,200),company:str(r.company_name,200),location,description:html(`${str(r.description,30000)}${str(r.requirements,30000)}`),employment:str(r.employment_type_code,100),remote:r.remote===true,pay:structuredPay(s.min,s.max,s.period,s.currency,location),posted:date(r.published_at)}));}break;
 case 'smartrecruiters':{const p=obj(payload);rows=arr(p.content);total=Number(p.totalFound)||0;for(const r of rows.map(obj)){const id=str(r.id,100);if(!/^[\w-]{1,100}$/.test(id))continue;const url=link(`https://jobs.smartrecruiters.com/${enc(feed.board)}/${enc(id)}`);if(!url)continue;const l=obj(r.location),location=str(l.fullLocation,300)||list(l.city,l.region,l.country);add(record({url,title:str(r.name,200),company:str(obj(r.company).name,200),location,description:'',employment:str(obj(r.typeOfEmployment).label,100),remote:l.remote===true,posted:date(r.releasedDate)}));}break;}
 case 'workable':{const p=obj(payload);rows=arr(p.jobs);for(const r of rows.map(obj)){const code=str(r.shortcode,40),url=link(r.url)??(/^[A-Z0-9]{4,20}$/i.test(code)?link(`https://apply.workable.com/j/${code}`):null);if(!url)continue;const first=obj(arr(r.locations)[0]),location=list(r.city??first.city,r.state??first.region,r.country??first.country);add(record({url,title:str(r.title,200),company:str(p.name,200),location,description:html(r.description),employment:str(r.employment_type,100),remote:r.telecommuting===true,posted:date(r.published_on)}));}break;}
 case 'workday':{const p=obj(payload),[tenant,site]=feed.board.split('/'),host=new URL(feed.api).host;rows=arr(p.jobPostings);total=Number(p.total)||0;for(const r of rows.map(obj)){const path=str(r.externalPath,500);if(!path.startsWith('/'))continue;const url=link(`https://${host}/${site}${path.startsWith('/job/')?path:`/job${path}`}`);if(!url||!tenant)continue;const location=str(r.locationsText,300);add(record({url,title:str(r.title,200),location,description:'',remote:/\bremote\b/i.test(location)}));}break;}
 case 'personio':{const xml=typeof payload==='string'?payload.slice(0,4000000):'';let i=0;for(;;){const s=xml.indexOf('<position>',i);if(s<0)break;const e=xml.indexOf('</position>',s);if(e<0)break;const b=xml.slice(s,e);i=e+11;rows.push(b);const head=b.split('<jobDescriptions>')[0],id=xmlText(head,'id')[0]??'';if(!/^\d{1,15}$/.test(id))continue;const url=link(`https://${feed.board}.jobs.personio.de/job/${id}`);if(!url)continue;const location=list(...xmlText(b,'office'));add(record({url,title:xmlText(head,'name')[0]??'',company:xmlText(head,'subcompany')[0]??'',location,description:html(xmlText(b,'value').join('</p><p>')),employment:list(xmlText(b,'employmentType')[0],xmlText(b,'schedule')[0]),remote:/\bremote\b/i.test(location),posted:date(xmlText(b,'createdAt')[0])}));}break;}
 }
 return {jobs,total:Math.max(total,rows.length)};
}
