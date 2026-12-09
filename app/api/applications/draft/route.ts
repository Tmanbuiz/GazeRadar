import {env} from 'cloudflare:workers';
import {context,failure} from '../../../../lib/server';
import {jsonBody} from '../../../../lib/request-body';
import {hit} from '../../../../lib/login';
import {emptyJobs,jsonValue,type JobProfile} from '../../../../lib/preferences';
import {draftLetter} from '../../../../lib/ai';
// AI-tailored draft. Sends only what the person reviewed: the job text, saved titles and skills,
// and the CV lines they chose. Nothing is sent to an employer from here.
export async function POST(req:Request){try{
 const {owner,db}=await context(req),b=await jsonBody<Record<string,unknown>>(req,70000);
 const text=(k:string,max:number)=>typeof b[k]==='string'?(b[k] as string).slice(0,max):'';
 const title=text('title',200),description=text('description',20000);
 if(!title||description.length<40)throw new Error('Add the job title and a description before asking for an AI draft.');
 const highlights=Array.isArray(b.highlights)?b.highlights.filter((h):h is string=>typeof h==='string').map(h=>h.slice(0,450)).slice(0,5):[];
 const now=Date.now();
 if(!await hit(db,'ai-draft:'+owner,10,3600000,now)||!await hit(db,'ai-draft:global',300,86400000,now))throw new Error('AI drafting limit reached. Try again later or use the template draft.');
 const p=await db.prepare("SELECT content FROM profiles WHERE owner=? AND kind='jobs'").bind(owner).first<{content:string}>();
 const draft=await draftLetter(env,{title,company:text('company',200),description,name:text('name',120),highlights,format:b.format==='short'?'short':'email'},jsonValue<JobProfile>(p?.content,emptyJobs));
 return Response.json(draft,{headers:{'cache-control':'no-store'}});
}catch(e){return failure(e);}}
