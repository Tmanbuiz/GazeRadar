import {cached,putCache} from './cache.ts';
// A starting rate for estimates from the Bank of Canada's free Valet API. The first series is what new insured
// 5-year-plus fixed mortgages actually averaged; the fallback is the big banks' posted rate, which most offers beat.
export type MarketRate={rate:number;date:string;label:string;series:string};
export const RATE_SERIES=[
 {name:'V122667780',label:'Average rate on new insured 5-year+ fixed mortgages (Bank of Canada)'},
 {name:'V80691335',label:'Big banks’ posted 5-year fixed rate (Bank of Canada). Most offers are lower.'},
];
export function parseValet(body:unknown,series:string):{rate:number;date:string}|null{
 const list=(body as {observations?:Record<string,unknown>[]})?.observations;if(!Array.isArray(list)||!list.length)return null;
 const last=list[list.length-1],value=Number((last?.[series] as {v?:unknown})?.v);
 return Number.isFinite(value)&&value>=0.5&&value<=25?{rate:value,date:String(last?.d??'').slice(0,10)}:null;
}
export async function marketRate(db:D1Database,f:typeof fetch=fetch,now=Date.now()):Promise<MarketRate|null>{
 const hit=await cached<MarketRate>(db,'rate:5y',now);if(hit)return hit;
 for(const s of RATE_SERIES){
  try{
   const r=await f(`https://www.bankofcanada.ca/valet/observations/${s.name}/json?recent=1`,{signal:AbortSignal.timeout(8000),headers:{accept:'application/json'}});
   if(!r.ok){await r.body?.cancel();continue;}
   const parsed=parseValet(await r.json(),s.name);if(!parsed)continue;
   const result={...parsed,label:s.label,series:s.name};
   await putCache(db,'rate:5y',result,12*3600000,now);
   return result;
  }catch{/* try the next series */}
 }
 return null;
}
