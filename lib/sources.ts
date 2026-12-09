import {jobCandidates,LINKED_JOB_LIMIT} from './job-discovery.ts';
import {pageData,readPage,type Link} from './monitor.ts';
import {microdataJobs,structuredListings} from './structured.ts';
import {detectFeed,feedRequest,FEED_LIMIT,linkedFeeds,parseFeed,validFeed,WORKDAY_PAGE,WORKDAY_PAGES,type Feed,type Provider} from './ats.ts';
import type {Job,Home} from './matching.ts';
import {homeCandidates,LINKED_HOME_LIMIT,textHome} from './home-discovery.ts';
import {robotsAllows,ROBOTS_BLOCKED} from './robots.ts';
export type SourcePage={lines:string[];links:Link[];jobs:Job[];homes:Home[];truncated:boolean;structured:boolean;provider?:Provider;feeds?:{url:string;provider:Provider}[];rendered?:boolean};
// Returns the fully rendered HTML of a JavaScript-only page (Cloudflare Browser Run), when enabled.
export type Renderer=(url:string)=>Promise<{html:string;url:string}>;
export type ReadOptions={render?:Renderer|null;robots?:boolean};

// Kept for callers that only need to know whether a URL is an official board feed.
export function jobFeed(input:string):{kind:Provider;url:string}|null {const f=detectFeed(input);return f?{kind:f.provider,url:f.api}:null;}

// Providers are fixed official endpoints, never a proxy to arbitrary destinations.
async function feedBody(url:string,init:RequestInit,f:typeof fetch):Promise<string>{
 const r=await f(url,{...init,redirect:'manual',signal:AbortSignal.timeout(18000)});
 if(!r.ok){await r.body?.cancel();throw new Error(`Job source returned ${r.status}. Review the source URL or try later.`);}
 const reader=r.body?.getReader();if(!reader)throw new Error('The job source returned an empty response.');
 const chunks:Uint8Array[]=[];let size=0;
 while(true){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>4000000){await reader.cancel();throw new Error('This job source is too large. Use a smaller careers page.');}chunks.push(value);}
 const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}return new TextDecoder().decode(bytes);
}

export async function readFeed(feed:Feed,f:typeof fetch=fetch):Promise<SourcePage>{
 const jobs:Job[]=[];let total=0;
 // Workday is paged; a few pages keep each scheduled run within Cloudflare's per-run request budget.
 const pages=feed.provider==='workday'?WORKDAY_PAGES:1;
 for(let page=0;page<pages;page++){
  const {url,init}=feedRequest(feed,page),body=await feedBody(url,init,f);
  let payload:unknown=body;
  if(feed.format==='json')try{payload=JSON.parse(body);}catch{payload=null;}
  if(!validFeed(feed,payload))throw new Error('The job source returned an unexpected format. Try the employer’s careers page.');
  const parsed=parseFeed(feed,payload);
  jobs.push(...parsed.jobs);total=Math.max(total,parsed.total,jobs.length);
  if(parsed.jobs.length<WORKDAY_PAGE||jobs.length>=total)break;
 }
 const unique=[...new Map(jobs.map(j=>[j.url,j])).values()].slice(0,FEED_LIMIT);
 // A partial feed never implies that missing postings closed.
 return {jobs:unique,homes:[],lines:unique.map(j=>`${j.title} ${j.location}`),links:[],truncated:total>unique.length||unique.length>=FEED_LIMIT,structured:true,provider:feed.provider};
}

export async function readSource(url:string,category:string,f:typeof fetch=fetch,opts:ReadOptions={}):Promise<SourcePage> {
 if(opts.robots&&!(await robotsAllows(url,f)))throw new Error(ROBOTS_BLOCKED);
 const feed=category==='jobs'?detectFeed(url):null;
 if(feed)return readFeed(feed,f);
 let page:{lines:string[];links:Link[];truncated:boolean;html:string;url:string};let rendered=false;
 if(opts.render){const r=await opts.render(url);page={...pageData(r.html,r.url),html:r.html,url:r.url};rendered=true;}
 else page=await readPage(url,f,category!=='website');
 const data=structuredListings(page.html,page.url);
 if(category==='jobs'&&!data.jobs.length)data.jobs=microdataJobs(page.html,page.url,page.lines);
 // An employer page that links to an official board: suggest the complete feed instead.
 const feeds=category==='jobs'?linkedFeeds(page.html,page.links.map(l=>l.href)).map(x=>({url:x.careers,provider:x.provider})):[];
 if(category==='jobs'&&!data.jobs.length){
  const candidates=jobCandidates(page.links,page.url);
  const discovered=await Promise.allSettled(candidates.slice(0,LINKED_JOB_LIMIT).map(async href=>{
   const detail=await readPage(href,f,true),found=structuredListings(detail.html,detail.url).jobs;
   return found.length?found:microdataJobs(detail.html,detail.url,detail.lines);
  }));
  const jobs=discovered.flatMap(r=>r.status==='fulfilled'?r.value:[]);
  if(jobs.length){
   const unique=[...new Map(jobs.map(j=>[j.url,j])).values()];
   // Linked pages are a sample, not a complete employer feed. Never infer that
   // jobs missing from this sample have closed or disappeared.
   return {...page,jobs:unique,homes:[],truncated:true,structured:true,feeds,rendered};
  }
 }
 if(category==='housing'&&!data.homes.length){
  // A list page without listing data: read the individual listing pages it links to (a sample, never a complete feed).
  const candidates=homeCandidates(page.links,page.url).slice(0,LINKED_HOME_LIMIT);
  const found=await Promise.allSettled(candidates.map(async href=>{
   if(opts.robots&&!(await robotsAllows(href,f)))return [];
   const detail=await readPage(href,f,true),homes=structuredListings(detail.html,detail.url).homes;
   if(homes.length)return homes.slice(0,1);
   const single=textHome(detail);return single?[single]:[];
  }));
  const homes=[...new Map(found.flatMap(r=>r.status==='fulfilled'?r.value:[]).map(h=>[h.url,h])).values()];
  if(homes.length)return {...page,jobs:[],homes,truncated:true,structured:true,feeds,rendered};
  // A single listing page with no listing data: read the one home from its text.
  if(!candidates.length){const single=textHome(page);if(single)return {...page,jobs:[],homes:[single],truncated:false,structured:true,feeds,rendered};}
 }
 const structured=category==='jobs'?data.jobs.length>0:category==='housing'?data.homes.length>0:false;
 if(!structured&&page.lines.join('').length<120)throw new Error(rendered?'Not enough readable text even after rendering the page. Try a more specific careers URL.':'Not enough readable text or listing data. Try a direct source URL or check again later.');
 return {...page,...data,truncated:page.truncated||data.truncated,structured,feeds,rendered};
}
