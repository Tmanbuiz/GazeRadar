import {deliverPush} from './push.ts';
import type {PushEnv} from './push-provider.ts';
import {checkWatch,type WatchRow} from './checker.ts';
import {deliverNotifications,type MailEnv} from './notifications.ts';
import {runReminders} from './pipeline.ts';
import {sharedReader,sourceReader,type RenderEnv,type SourceReader} from './render.ts';
import {jsonValue} from './preferences.ts';
import {hit} from './login.ts';
import {pruneEmbeddings} from './ai.ts';
import {pruneCache} from './cache.ts';
// Each run checks up to WATCHES_PER_RUN distinct sources; watches that share a URL share one fetch.
export const WATCHES_PER_RUN=6,CHECK_CONCURRENCY=3,DUE_SCAN=40,QUEUE_GROUPS=40,QUEUE_LEASE=600000;
export type QueueBinding={sendBatch(messages:{body:unknown}[]):Promise<unknown>};
export type SchedulerEnv=MailEnv&PushEnv&RenderEnv&{CHECK_QUEUE?:QueueBinding};
type Deps={read?:SourceReader};

const groupKey=(w:WatchRow)=>`${w.category}|${jsonValue<{render?:boolean}>(w.options,{}).render?1:0}|${w.url}`;
export function groupDue(rows:WatchRow[],limit:number):WatchRow[][] {
 const groups=new Map<string,WatchRow[]>();
 for(const w of rows){const k=groupKey(w),g=groups.get(k);if(g)g.push(w);else if(groups.size<limit)groups.set(k,[w]);}
 return [...groups.values()];
}

export async function checkGroups(db:D1Database,groups:WatchRow[][],read:SourceReader,now:number):Promise<{checked:number;failed:number}> {
 let checked=0,failed=0;const shared=sharedReader(read);
 // Checks are mostly network waits, so a few sources run side by side. Each watch keeps its own lock.
 for(let i=0;i<groups.length;i+=CHECK_CONCURRENCY){
  const results=await Promise.allSettled(groups.slice(i,i+CHECK_CONCURRENCY).flatMap(g=>g.map(watch=>checkWatch({db,watch,now,read:shared}))));
  for(const r of results){if(r.status==='fulfilled')checked++;else failed++;}
 }
 return {checked,failed};
}

export async function runScheduled(db:D1Database,env:SchedulerEnv,now=Date.now(),deps:Deps={}) {
 await db.prepare("INSERT INTO throttle (key,count,window_start) VALUES ('scheduler:last_run',1,?) ON CONFLICT(key) DO UPDATE SET window_start=excluded.window_start").bind(now).run();
 const due=await db.prepare('SELECT * FROM watches WHERE active=1 AND next_check<=? AND (checked IS NULL OR checked<=?) AND (checking=0 OR checking<?) AND options NOT LIKE \'%"inbox":true%\' AND options NOT LIKE \'%"manual":true%\' ORDER BY next_check ASC LIMIT ?').bind(now,now-60000,now-120000,DUE_SCAN).all<WatchRow>();
 const read=deps.read??sourceReader(env,db,now);
 let checked=0,failed=0,queued=0;
 if(env.CHECK_QUEUE){
  // With a queue, the cron only hands out work. A lease keeps the same watches from being queued twice.
  const groups=groupDue(due.results,QUEUE_GROUPS),ids=groups.flat().map(w=>w.id);
  if(ids.length){
   await db.batch(ids.map(id=>db.prepare('UPDATE watches SET next_check=? WHERE id=? AND next_check<=?').bind(now+QUEUE_LEASE,id,now)));
   await env.CHECK_QUEUE.sendBatch(groups.map(g=>({body:{ids:g.map(w=>w.id)}})));queued=groups.length;
  }
 }else ({checked,failed}=await checkGroups(db,groupDue(due.results,WATCHES_PER_RUN),read,now));
 const reminders=await runReminders(db,now).catch(e=>{console.error('gazeradar.reminders.failure',e instanceof Error?e.message.slice(0,200):'unknown');return {followUps:0,deadlines:0};});
 if(await hit(db,'maintenance:embeddings',1,86400000,now).catch(()=>false)){await pruneEmbeddings(db,now).catch(()=>{});await pruneCache(db,now);}
 const mail=await deliverNotifications({db,env,now});
 const push=await deliverPush(db,env);
 return {checked,failed,queued,reminders,mail,push};
}

// Queue consumer: each message names watches that share one source.
export async function runQueued(db:D1Database,env:SchedulerEnv,messages:{body:unknown}[],now=Date.now(),deps:Deps={}) {
 const read=deps.read??sourceReader(env,db,now),groups:WatchRow[][]=[];
 for(const m of messages){
  const ids=((m.body as {ids?:unknown})?.ids);if(!Array.isArray(ids))continue;
  const clean=ids.filter((x):x is string=>typeof x==='string'&&x.length<=100).slice(0,50);if(!clean.length)continue;
  const rows=await db.prepare(`SELECT * FROM watches WHERE active=1 AND id IN (${clean.map(()=>'?').join(',')})`).bind(...clean).all<WatchRow>();
  if(rows.results.length)groups.push(rows.results);
 }
 return checkGroups(db,groups,read,now);
}
