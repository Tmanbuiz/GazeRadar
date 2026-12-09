// Optional rendering of JavaScript-only pages with Cloudflare Browser Run (binding BROWSER).
// Used only for watches where the person turned on "Render JavaScript", within a daily allowance,
// because the Workers Free plan includes 10 browser minutes a day.
import {hit} from './login.ts';
import {validUrl} from './monitor.ts';
import {readSource,type Renderer,type SourcePage} from './sources.ts';
export type BrowserBinding={quickAction?:(action:string,options:Record<string,unknown>)=>Promise<Response>};
export type RenderEnv={BROWSER?:BrowserBinding;RENDER_DAILY_LIMIT?:string};
export type SourceReader=(url:string,category:string,options?:{render?:boolean;robots?:boolean})=>Promise<SourcePage>;
export const browserReady=(env:RenderEnv)=>typeof env.BROWSER?.quickAction==='function';
export const renderLimit=(env:RenderEnv)=>Math.min(1000,Math.max(1,Math.floor(Number(env.RENDER_DAILY_LIMIT)||40)));

export function makeRenderer(env:RenderEnv,db:D1Database,now=Date.now()):Renderer|null {
 const browser=env.BROWSER;
 if(!browser?.quickAction)return null;
 return async url=>{
  const target=validUrl(url);
  if(!(await hit(db,'render:day',renderLimit(env),86400000,now)))throw new Error('Today’s JavaScript rendering allowance is used up. This page will be checked again later.');
  const res=await browser.quickAction!('content',{url:target,gotoOptions:{waitUntil:'networkidle2',timeout:25000},rejectResourceTypes:['image','media','font']});
  if(!res.ok){await res.body?.cancel();throw new Error(`The page could not be rendered (status ${res.status}). Try again later.`);}
  let html='';
  if(/json/i.test(res.headers.get('content-type')||'')){const data=await res.json() as {result?:unknown};html=typeof data?.result==='string'?data.result:'';}
  else html=await res.text();
  if(!html.trim())throw new Error('The rendered page was empty. Try again later.');
  return {html:html.slice(0,2000000),url:target};
 };
}

export function sourceReader(env:RenderEnv,db:D1Database,now=Date.now(),f:typeof fetch=fetch):SourceReader {
 const render=makeRenderer(env,db,now);
 return (url,category,options={})=>{
  if(options.render&&!render)throw new Error('JavaScript rendering is not enabled on this server. Turn off “Render JavaScript” for this watch, or enable the Browser Run binding.');
  return readSource(url,category,f,{render:options.render?render:null,robots:!!options.robots});
 };
}

// One fetch per URL per scheduled run: watches that share a source reuse the same result.
export function sharedReader(read:SourceReader):SourceReader {
 const cache=new Map<string,Promise<SourcePage>>();
 return (url,category,options={})=>{
  const key=`${category}|${options.render?1:0}|${options.robots?1:0}|${url}`;
  let p=cache.get(key);if(!p){p=read(url,category,options);cache.set(key,p);}
  return p;
 };
}
