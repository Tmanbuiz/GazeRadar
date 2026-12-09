'use client';
import {useState} from 'react';
import {Layers} from 'lucide-react';
import {sourcePacks} from '../lib/source-packs';
import type {SuggestedWatch} from './watch-suggestions';
import {defaultOptions} from '../lib/preferences';
type PackWatch={name:string;url:string;keywords:string;category:'housing';intervalHours:number;emailEnabled:boolean;options:typeof defaultOptions};

// One-tap bundles of hand-checked employer pages. Each source becomes an ordinary watch the person can edit or delete.
export default function SourcePacks({existing,add,refresh,limit,category='jobs'}:{existing:string[];add:(watch:SuggestedWatch|PackWatch)=>Promise<unknown>;refresh:()=>Promise<void>;limit:number|null;category?:'jobs'|'housing'}){
 const packs=sourcePacks.filter(p=>(p.category??'jobs')===category);
 const [busy,setBusy]=useState(''),[message,setMessage]=useState(''),[picked,setPicked]=useState<Record<string,boolean>>({});
 async function follow(id:string){
  const pack=packs.find(p=>p.id===id);if(!pack)return;
  const chosen=pack.sources.filter(s=>!existing.includes(s.url)&&picked[s.url]!==false);
  if(!chosen.length){setMessage('You already follow every source in this pack.');return;}
  setBusy(id);setMessage('');const done:string[]=[],errors:string[]=[];
  try{
   for(const s of chosen){
    try{await add(category==='housing'?{name:s.name,url:s.url,keywords:'',category:'housing',intervalHours:6,emailEnabled:true,options:{...defaultOptions,robots:true}}:{name:s.name,url:s.url,keywords:'',category:'jobs',intervalHours:6,emailEnabled:true});done.push(s.name);}
    catch(e){errors.push(`${s.name}: ${e instanceof Error?e.message:'Could not add.'}`);if(e instanceof Error&&/supports \d+ watches/.test(e.message))break;}
   }
   await refresh();
   setMessage([done.length?`${done.length} source${done.length===1?'':'s'} added. ${category==='housing'?'Listings are matched to your housing preferences':'Keywords follow your saved job preferences'}, and the first check sets a baseline.`:'',...errors].filter(Boolean).join(' '));
  }finally{setBusy('');}
 }
 return <section className="settings-card" aria-labelledby="source-packs-title">
  <span className="settings-icon"><Layers size={22}/></span><h2 id="source-packs-title">Source packs</h2>
  <p>{category==='housing'?'Start with Fredericton landlords and rental listing pages. Each read follows the site’s robots.txt; pages without listing data produce text alerts rather than home cards.':'Start with employers that hire in New Brunswick. Every source was checked by hand; some are ordinary pages that produce text alerts rather than job cards.'}{limit!==null?` Each source counts toward your ${limit}-watch limit.`:''}</p>
  <div className="watch-grid">{packs.map(pack=>{const left=pack.sources.filter(s=>!existing.includes(s.url));return <article className="watch-card" key={pack.id}>
   <h3>{pack.title}</h3><p className="field-hint">{pack.summary}</p>
   <ul className="pack-list">{pack.sources.map(s=><li key={s.url}><label className="check-label"><input type="checkbox" disabled={existing.includes(s.url)||!!busy} checked={existing.includes(s.url)||picked[s.url]!==false} onChange={e=>setPicked({...picked,[s.url]:e.target.checked})}/><span><a href={s.url} target="_blank" rel="noreferrer noopener">{s.name}</a>{existing.includes(s.url)?' · following':''}<br/><small>{s.note}</small></span></label></li>)}</ul>
   <button type="button" className="btn secondary" disabled={!!busy||!left.length} onClick={()=>void follow(pack.id)}>{busy===pack.id?'Adding…':left.length?`Follow ${left.filter(s=>picked[s.url]!==false).length} source${left.filter(s=>picked[s.url]!==false).length===1?'':'s'}`:'All followed'}</button>
  </article>;})}</div>
  <p role="status" className="field-hint">{message}</p>
 </section>;
}
