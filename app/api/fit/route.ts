import {env} from 'cloudflare:workers';
import {context,failure} from '../../../lib/server';
import {emptyJobs,jsonValue,type JobProfile} from '../../../lib/preferences';
import {matchJob,type Job} from '../../../lib/matching';
import {aiReady,fitLabels,fitScores} from '../../../lib/ai';
// AI similarity between the saved profile and current job matches. An estimate for ordering, never a filter.
export async function GET(req:Request){try{
 const {owner,db}=await context(req);
 if(!aiReady(env))return Response.json({enabled:false,scores:{},labels:{}},{headers:{'cache-control':'no-store'}});
 const p=await db.prepare("SELECT content FROM profiles WHERE owner=? AND kind='jobs'").bind(owner).first<{content:string}>();
 const profile=jsonValue<JobProfile>(p?.content,emptyJobs);
 // A light query: current, undismissed jobs only.
 const current=await db.prepare("SELECT url,content FROM opportunities WHERE owner=? AND category='jobs' AND available=1 AND state!='dismissed' ORDER BY updated DESC LIMIT 300").bind(owner).all<{url:string;content:string}>();
 const rows=current.results.flatMap(r=>{const listing=jsonValue<Job|null>(r.content,null);return listing&&matchJob(listing,profile).relevant?[{url:r.url,listing}]:[];});
 const scores=await fitScores(db,env,profile,[...new Map(rows.map(r=>[r.url,r])).values()].slice(0,200));
 // Only offer AI ordering when scores exist (AI unavailable, capped or no profile → newest first only).
 return Response.json({enabled:scores.size>0,scores:Object.fromEntries([...scores].map(([u,s])=>[u,Math.round(s*1000)/1000])),labels:Object.fromEntries(fitLabels(scores))},{headers:{'cache-control':'no-store'}});
}catch(e){return failure(e);}}
