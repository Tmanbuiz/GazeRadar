// Application pipeline: notes, follow-up dates and reminders.
// Reminders land in the alert inbox like any other event, so email, push and the inbox all follow
// the person's existing delivery settings.
export const NOTES_LIMIT=4000,DEADLINE_WINDOW=48*3600000,VIEWING_NOTICE=2*3600000;
// What to have ready for a rental application or a purchase. Stored as the keys that are ticked.
export const checklistItems={
 rent:[['id','Photo ID'],['income','Proof of income (pay stubs or a job letter)'],['references','References (past landlord, employer)'],['credit','Credit report or score'],['deposit','Deposit ready (pay after the viewing, get a receipt)'],['insurance','Tenant insurance quote']],
 buy:[['preapproval','Mortgage pre-approval'],['down','Down payment and closing costs ready'],['lawyer','Real estate lawyer chosen'],['inspection','Home inspection booked'],['insurance','Home insurance quote'],['tax','Transfer tax budgeted (1% in NB)']],
} as const;
const checklistKeys=new Set<string>([...checklistItems.rent,...checklistItems.buy].map(([k])=>k));

export function eventStatement(db:D1Database,e:{owner:string;watchId:string;name:string;url:string;category:string;title:string;kind:string;items:{t:string;h?:string}[];now:number}):D1PreparedStatement {
 return db.prepare("INSERT INTO events (id,owner,watch_id,name,url,content,created,category,emailed) VALUES (?,?,?,?,?,?,?,?,CASE WHEN EXISTS (SELECT 1 FROM notifications n JOIN watches w ON w.owner=n.owner WHERE n.owner=? AND n.frequency!='off' AND w.id=? AND w.email_enabled=1) THEN 0 ELSE 1 END)")
  .bind(crypto.randomUUID(),e.owner,e.watchId,e.name.slice(0,200),e.url,JSON.stringify({v:3,title:e.title,kind:e.kind,items:e.items.slice(0,30),more:Math.max(0,e.items.length-30)}),e.now,e.category,e.owner,e.watchId);
}

// Accepts a date ("2026-12-15") or a timestamp; dates mean 9:00 UTC that day, early enough for Atlantic mornings.
export function followUpTime(raw:unknown,now=Date.now()):number|null {
 if(raw===null||raw===undefined||raw==='')return null;
 const s=String(raw).trim(),t=/^\d{4}-\d{2}-\d{2}$/.test(s)?Date.parse(`${s}T13:00:00Z`):typeof raw==='number'?raw:Date.parse(s);
 if(!Number.isFinite(t))throw new Error('Choose a valid follow-up date.');
 if(t<now-86400000||t>now+366*86400000)throw new Error('Choose a follow-up date within the next year.');
 return t;
}

export function viewingTime(raw:unknown,now=Date.now()):number|null {
 if(raw===null||raw===undefined||raw==='')return null;
 const t=typeof raw==='number'?raw:Date.parse(String(raw));
 if(!Number.isFinite(t))throw new Error('Choose a valid viewing date and time.');
 if(t<now-86400000||t>now+366*86400000)throw new Error('Choose a viewing time within the next year.');
 return t;
}
export function checklistValue(raw:unknown):string{
 if(!Array.isArray(raw)||raw.length>20||raw.some(x=>typeof x!=='string'||!checklistKeys.has(x)))throw new Error('Choose checklist items from the list.');
 return [...new Set(raw as string[])].join(',');
}
export async function updateTracking(db:D1Database,owner:string,id:string,input:{notes?:unknown;followUp?:unknown;viewing?:unknown;checklist?:unknown},now=Date.now()):Promise<void> {
 const target=await db.prepare('SELECT url FROM opportunities WHERE id=? AND owner=?').bind(id,owner).first<{url:string}>();
 if(!target)throw new Error('This item is no longer available. Refresh and try again.');
 const notes=input.notes===undefined?null:String(input.notes).slice(0,NOTES_LIMIT);
 const follow=input.followUp===undefined?undefined:followUpTime(input.followUp,now);
 if(input.viewing!==undefined||input.checklist!==undefined){
  const viewing=input.viewing===undefined?undefined:viewingTime(input.viewing,now),checklist=input.checklist===undefined?null:checklistValue(input.checklist);
  await db.prepare(`INSERT INTO tracking (owner,url,checklist,viewing,viewing_sent,updated) VALUES (?,?,COALESCE(?,''),?,0,?)
   ON CONFLICT(owner,url) DO UPDATE SET checklist=COALESCE(?,tracking.checklist),
    viewing=CASE WHEN ?=1 THEN excluded.viewing ELSE tracking.viewing END,
    viewing_sent=CASE WHEN ?=1 THEN 0 ELSE tracking.viewing_sent END,updated=excluded.updated`)
   .bind(owner,target.url,checklist,viewing??null,now,checklist,viewing===undefined?0:1,viewing===undefined?0:1).run();
  if(input.notes===undefined&&input.followUp===undefined)return;
 }
 await db.prepare(`INSERT INTO tracking (owner,url,notes,follow_up,follow_up_sent,updated) VALUES (?,?,COALESCE(?,''),?,0,?)
  ON CONFLICT(owner,url) DO UPDATE SET notes=COALESCE(?,tracking.notes),
   follow_up=CASE WHEN ?=1 THEN excluded.follow_up ELSE tracking.follow_up END,
   follow_up_sent=CASE WHEN ?=1 THEN 0 ELSE tracking.follow_up_sent END,updated=excluded.updated`)
  .bind(owner,target.url,notes,follow??null,now,notes,follow===undefined?0:1,follow===undefined?0:1).run();
}

type Due={owner:string;url:string;watch_id:string;name:string;category:string};
export async function runReminders(db:D1Database,now=Date.now()):Promise<{followUps:number;deadlines:number;viewings:number}> {
 let followUps=0,deadlines=0;
 const due=await db.prepare(`SELECT t.owner,t.url,o.watch_id,o.name,o.category FROM tracking t
  JOIN opportunities o ON o.owner=t.owner AND o.url=t.url
  WHERE t.follow_up_sent=0 AND t.follow_up IS NOT NULL AND t.follow_up<=? GROUP BY t.owner,t.url LIMIT 25`).bind(now).all<Due>();
 for(const r of due.results){
  // Claim first so two overlapping runs cannot both send the same reminder.
  const claim=await db.prepare('UPDATE tracking SET follow_up_sent=1 WHERE owner=? AND url=? AND follow_up_sent=0').bind(r.owner,r.url).run();
  if(!claim.meta.changes)continue;
  await eventStatement(db,{owner:r.owner,watchId:r.watch_id,name:r.name,url:r.url,category:r.category,title:'Follow-up reminder',kind:'reminder',items:[{t:`Follow up on ${r.name}. You set this reminder in GazeRadar.`,h:r.url}],now}).run();
  followUps++;
 }
 // Saved jobs whose published deadline is within two days. Applied or dismissed jobs are left alone.
 const saved=await db.prepare(`SELECT o.owner,o.url,o.watch_id,o.name,o.category,json_extract(o.content,'$.expires') AS expires FROM opportunities o
  WHERE o.state='saved' AND o.category='jobs' AND o.available=1 AND json_valid(o.content) AND json_extract(o.content,'$.expires') IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM tracking t WHERE t.owner=o.owner AND t.url=o.url AND t.deadline_sent=1)
  GROUP BY o.owner,o.url LIMIT 200`).all<Due&{expires:string}>();
 for(const r of saved.results){
  const at=Date.parse(r.expires);if(!Number.isFinite(at)||at<now||at>now+DEADLINE_WINDOW)continue;
  const claim=await db.prepare(`INSERT INTO tracking (owner,url,deadline_sent,updated) VALUES (?,?,1,?)
   ON CONFLICT(owner,url) DO UPDATE SET deadline_sent=1,updated=excluded.updated WHERE tracking.deadline_sent=0`).bind(r.owner,r.url,now).run();
  if(!claim.meta.changes)continue;
  await eventStatement(db,{owner:r.owner,watchId:r.watch_id,name:r.name,url:r.url,category:r.category,title:'Closing soon',kind:'deadline',items:[{t:`${r.name} closes soon. The posting lists a deadline of ${r.expires.slice(0,25)}. Confirm it on the original posting.`,h:r.url}],now}).run();
  deadlines++;
  if(deadlines>=25)break;
 }
 // Viewings: one reminder about two hours before. Kept separate so an older database never blocks the reminders above.
 let viewings=0;
 try{
  const soon=await db.prepare(`SELECT t.owner,t.url,o.watch_id,o.name,o.category,t.viewing FROM tracking t
   JOIN opportunities o ON o.owner=t.owner AND o.url=t.url
   WHERE t.viewing_sent=0 AND t.viewing IS NOT NULL AND t.viewing<=? AND t.viewing>? GROUP BY t.owner,t.url LIMIT 25`).bind(now+VIEWING_NOTICE,now-3600000).all<Due&{viewing:number}>();
  for(const r of soon.results){
   const claim=await db.prepare('UPDATE tracking SET viewing_sent=1 WHERE owner=? AND url=? AND viewing_sent=0').bind(r.owner,r.url).run();
   if(!claim.meta.changes)continue;
   const minutes=Math.round((r.viewing-now)/60000),when=minutes<=5?'now':minutes<90?`in about ${minutes} minutes`:`in about ${Math.round(minutes/60)} hours`;
   await eventStatement(db,{owner:r.owner,watchId:r.watch_id,name:r.name,url:r.url,category:r.category,title:'Viewing reminder',kind:'reminder',items:[{t:`Your viewing for ${r.name} is ${when}. Bring photo ID and your questions, and don’t pay a deposit before you’ve seen the place.`,h:r.url}],now}).run();
   viewings++;
  }
 }catch(e){if(!/no such column/i.test(String(e)))throw e;}
 return {followUps,deadlines,viewings};
}
