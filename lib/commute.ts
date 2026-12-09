import {hit} from './login.ts';
import {lineHash} from './monitor.ts';
import {cached,putCache} from './cache.ts';
import type {Home} from './matching.ts';
import type {Place} from './preferences.ts';
// Driving times from listings to the places a person saves, using openrouteservice (free key, ORS_API_KEY).
// Addresses are geocoded once and cached; travel times are cached per listing and set of places.
export type CommuteEnv={ORS_API_KEY?:string};
export type Commute={label:string;minutes:number;km:number};
export const commuteReady=(env:CommuteEnv)=>typeof env.ORS_API_KEY==='string'&&env.ORS_API_KEY.length>10;
const DAY=86400000,ORS='https://api.openrouteservice.org';
const DAILY_GEOCODES=300,DAILY_MATRICES=300,BATCH=20;

async function geocode(db:D1Database,key:string,address:string,f:typeof fetch,now:number):Promise<[number,number]|null>{
 const k=`geo:${address.toLowerCase().replace(/\s+/g,' ').trim().slice(0,200)}`;
 const hitCache=await cached<{c:[number,number]|null}>(db,k,now);if(hitCache)return hitCache.c;
 if(!(await hit(db,'ors:geo:day',DAILY_GEOCODES,DAY,now)))return null;
 const r=await f(`${ORS}/geocode/search?${new URLSearchParams({api_key:key,text:address,'boundary.country':'CA',size:'1'})}`,{signal:AbortSignal.timeout(8000)});
 if(!r.ok){await r.body?.cancel();return null;}
 const data=await r.json() as {features?:{geometry?:{coordinates?:unknown}}[]};
 const c=data.features?.[0]?.geometry?.coordinates;
 const point:[number,number]|null=Array.isArray(c)&&c.length>=2&&c.every(x=>typeof x==='number'&&Number.isFinite(x))?[c[0] as number,c[1] as number]:null;
 await putCache(db,k,{c:point},point?90*DAY:7*DAY,now);
 return point;
}

export async function commuteTimes(db:D1Database,env:CommuteEnv,homes:Home[],places:Place[],f:typeof fetch=fetch,now=Date.now()):Promise<Record<string,Commute[]>>{
 const out:Record<string,Commute[]>={};
 if(!commuteReady(env)||!places.length||!homes.length)return out;
 const key=env.ORS_API_KEY!;
 const targets=(await Promise.all(places.slice(0,4).map(async p=>({p,c:await geocode(db,key,p.address,f,now)})))).filter(x=>x.c) as {p:Place;c:[number,number]}[];
 if(!targets.length)return out;
 const signature=lineHash(JSON.stringify(targets.map(t=>[t.p.label,t.c])));
 const pending:{url:string;c:[number,number]}[]=[];let geocodes=0;
 for(const h of homes.slice(0,60)){
  const k=`commute:${signature}:${lineHash(h.url)}`,known=await cached<Commute[]>(db,k,now);
  if(known){out[h.url]=known;continue;}
  let c:[number,number]|null=h.lat!=null&&h.lon!=null?[h.lon,h.lat]:null;
  // Only street addresses are worth geocoding; a bare city name would place every listing at the city centre.
  if(!c&&/\d/.test(h.location)&&geocodes<15){geocodes++;c=await geocode(db,key,h.location,f,now);}
  if(c)pending.push({url:h.url,c});
 }
 for(let i=0;i<pending.length&&i<BATCH*2;i+=BATCH){
  const batch=pending.slice(i,i+BATCH);
  if(!(await hit(db,'ors:matrix:day',DAILY_MATRICES,DAY,now)))break;
  const r=await f(`${ORS}/v2/matrix/driving-car`,{method:'POST',signal:AbortSignal.timeout(10000),headers:{authorization:key,'content-type':'application/json'},
   body:JSON.stringify({locations:[...batch.map(b=>b.c),...targets.map(t=>t.c)],sources:batch.map((_,n)=>n),destinations:targets.map((_,n)=>batch.length+n),metrics:['duration','distance'],units:'km'})});
  if(!r.ok){await r.body?.cancel();break;}
  const data=await r.json() as {durations?:(number|null)[][];distances?:(number|null)[][]};
  for(const [n,b] of batch.entries()){
   const times=targets.flatMap((t,m)=>{const s=data.durations?.[n]?.[m],d=data.distances?.[n]?.[m];return typeof s==='number'&&typeof d==='number'?[{label:t.p.label,minutes:Math.max(1,Math.round(s/60)),km:Math.round(d*10)/10}]:[];});
   if(times.length){out[b.url]=times;await putCache(db,`commute:${signature}:${lineHash(b.url)}`,times,30*DAY,now);}
  }
 }
 return out;
}
