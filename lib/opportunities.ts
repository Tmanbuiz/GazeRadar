import {listingUrl} from './listing-url.ts';
import type {Home, Job} from './matching.ts';

export const DISCOVERY_HISTORY_LIMIT = 200;
// Housing reuses the job stages with its own labels: interview = viewing booked, offer = approved, rejected = declined.
export const opportunityStates = ['new', 'saved', 'contacted', 'applied', 'interview', 'offer', 'rejected', 'dismissed'] as const;
// States a person chose on purpose. They survive rediscovery and do not count against history limits.
export const chosenStates = ['saved', 'contacted', 'applied', 'interview', 'offer', 'rejected', 'dismissed'] as const;
const chosenList = chosenStates.map(s=>`'${s}'`).join(',');
export type OpportunityState = typeof opportunityStates[number];

// Older duplicates may already disagree. Preserve a meaningful choice rather than
// letting a newly discovered source reset it. Explicit changes update every copy.
const choiceOrder = "CASE choice.state WHEN 'offer' THEN 0 WHEN 'interview' THEN 1 WHEN 'applied' THEN 2 WHEN 'rejected' THEN 3 WHEN 'contacted' THEN 4 WHEN 'saved' THEN 5 ELSE 6 END";

export function storeOpportunity(
 db:D1Database, source:{id:string;owner:string;category:string},
 listing:Job|Home, id:string, fingerprint:string, now:number,
):D1PreparedStatement {
 return db.prepare(`INSERT INTO opportunities
  (id,owner,watch_id,category,url,name,content,fingerprint,available,state,created,updated)
  VALUES (?,?,?,?,?,?,?,?,1,COALESCE((
   SELECT choice.state FROM opportunities choice
   WHERE choice.owner=? AND choice.url=? AND choice.state IN (${chosenList})
   ORDER BY ${choiceOrder} LIMIT 1
  ),'new'),?,?)
  ON CONFLICT(id) DO UPDATE SET name=excluded.name,content=excluded.content,
   fingerprint=excluded.fingerprint,available=1,state=excluded.state,updated=excluded.updated`)
  .bind(id,source.owner,source.id,source.category,listing.url,listing.title,
   JSON.stringify(listing),fingerprint,source.owner,listing.url,now,now);
}

export function trimOpportunityHistory(db:D1Database, owner:string, watchId:string):D1PreparedStatement {
 // Admit current discoveries first, then retain the most recent automatic history.
 // Explicit user choices do not count against this limit, including dismissals.
 return db.prepare(`DELETE FROM opportunities WHERE owner=? AND watch_id=? AND state='new'
  AND id NOT IN (SELECT id FROM opportunities WHERE owner=? AND watch_id=? AND state='new'
   ORDER BY available DESC,updated DESC,id DESC LIMIT ?)`)
  .bind(owner,watchId,owner,watchId,DISCOVERY_HISTORY_LIMIT);
}

export type OpportunityRow = {
 id:string;url:string;name:string;content:string;state:OpportunityState;available:number;
 source_name:string;updated:number;created:number;notes?:string;follow_up?:number|null;viewing?:number|null;checklist?:string;[key:string]:unknown;
};

export async function listOpportunityRows(db:D1Database, owner:string, kind:string):Promise<OpportunityRow[]> {
 const tracked=`SELECT o.*,w.name AS source_name,t.notes AS notes,t.follow_up AS follow_up,t.viewing AS viewing,t.checklist AS checklist,
  COALESCE((SELECT choice.state FROM opportunities choice
   WHERE choice.owner=o.owner AND choice.url=o.url AND choice.state IN (${chosenList})
   ORDER BY ${choiceOrder} LIMIT 1),'new') AS chosen_state
  FROM opportunities o JOIN watches w ON w.id=o.watch_id AND w.owner=o.owner
  LEFT JOIN tracking t ON t.owner=o.owner AND t.url=o.url
  WHERE o.owner=? AND o.category=? ORDER BY o.updated DESC LIMIT 500`;
 type Listed=OpportunityRow & {chosen_state:OpportunityState};
 let rows:{results:Listed[]};
 try{rows=await db.prepare(tracked).bind(owner,kind).all<Listed>();}
 catch(e){
  // Code can briefly run before its migration has been applied during a deployment.
  if(!/no such (?:table|column)/i.test(String(e)))throw e;
  rows=await db.prepare(tracked.replace(/t\.notes AS notes,t\.follow_up AS follow_up,t\.viewing AS viewing,t\.checklist AS checklist,/,'').replace(/\s*LEFT JOIN tracking t ON t\.owner=o\.owner AND t\.url=o\.url/,'')).bind(owner,kind).all<Listed>();
 }
 // "First seen" is when any of this person's sources first found the URL.
 const first=new Map<string,number>();for(const r of rows.results)first.set(r.url,Math.min(first.get(r.url)??r.created,r.created));
 const normalized=rows.results.map(({chosen_state,...row})=>({...row,created:first.get(row.url)??row.created,state:chosen_state}));
 if(kind!=='housing')return normalized;
 const grouped=new Map<string,OpportunityRow>();
 const rank:Record<OpportunityState,number>={offer:7,applied:6,interview:5,rejected:4,contacted:3,saved:2,dismissed:1,new:0};
 for(const row of normalized){
  try{
   const home=JSON.parse(row.content) as Home;
   row.url=listingUrl(row.url,row.url);home.url=row.url;
   const previous=grouped.get(row.url);
   if(previous){
    const details=JSON.parse(previous.content) as Home;
    // Rows are newest first. Fill missing values without replacing current facts.
    for(const key of Object.keys(home) as (keyof Home)[]){
     const value=details[key];
     if(value===null||value===''||value==='unknown'||Array.isArray(value)&&!value.length)
      Object.assign(details,{[key]:home[key]});
    }
    previous.content=JSON.stringify(details);
    if(rank[row.state]>rank[previous.state])previous.state=row.state;
    previous.available=Math.max(previous.available,row.available);
   }else{row.content=JSON.stringify(home);grouped.set(row.url,row);}
  }catch{grouped.set(row.url,row);}
 }
 return [...grouped.values()];
}

export async function updateOpportunityState(db:D1Database, owner:string, id:string, state:OpportunityState) {
 if(!opportunityStates.includes(state))throw new Error('Choose a valid saved-item status.');
 const target=await db.prepare('SELECT url,category FROM opportunities WHERE id=? AND owner=?').bind(id,owner).first<{url:string;category:string}>();
 if(target?.category==='housing'){
  const canonical=listingUrl(target.url,target.url);
  const copies=await db.prepare("SELECT id,url FROM opportunities WHERE owner=? AND category='housing'").bind(owner).all<{id:string;url:string}>();
  const statements=copies.results.filter(r=>{try{return listingUrl(r.url,r.url)===canonical;}catch{return false;}})
   .map(r=>db.prepare('UPDATE opportunities SET state=? WHERE id=? AND owner=?').bind(state,r.id,owner));
  if(statements.length)await db.batch(statements);
  return;
 }
 await db.prepare(`UPDATE opportunities SET state=? WHERE owner=?
  AND url=(SELECT url FROM opportunities WHERE id=? AND owner=?)`)
  .bind(state,owner,id,owner).run();
}
