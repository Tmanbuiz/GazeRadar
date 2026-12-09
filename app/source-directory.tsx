'use client';
import {useEffect,useState} from 'react';
import {Search,Users} from 'lucide-react';
import type {SuggestedWatch} from './watch-suggestions';
type Board={url:string;name:string;provider:string;region:string;jobs:number;last_ok:number};
const providerLabel=(p:string)=>p==='page'?'Careers page':p.charAt(0).toUpperCase()+p.slice(1)+' board';

// Boards other people chose to share. Only the public link, employer name, board type and region are stored.
export default function SourceDirectory({existing,add,refresh}:{existing:string[];add:(watch:SuggestedWatch)=>Promise<unknown>;refresh:()=>Promise<void>}){
 const [q,setQ]=useState(''),[region,setRegion]=useState(''),[data,setData]=useState<{regions:string[];boards:Board[]}|null>(null),[status,setStatus]=useState(''),[busy,setBusy]=useState('');
 useEffect(()=>{
  const timer=setTimeout(()=>{void (async()=>{try{const r=await fetch(`/api/directory?q=${encodeURIComponent(q)}&region=${encodeURIComponent(region)}`);const d=await r.json() as {regions:string[];boards:Board[];error?:string};if(!r.ok)throw new Error(d.error||'Directory unavailable.');setData(d);}catch(e){setStatus(e instanceof Error?e.message:'Directory unavailable.');}})();},250);
  return()=>clearTimeout(timer);
 },[q,region]);
 async function follow(b:Board){setBusy(b.url);setStatus('');try{await add({name:b.name.slice(0,100),url:b.url,keywords:'',category:'jobs',intervalHours:b.provider==='page'?6:1,emailEnabled:true});await refresh();setStatus(`${b.name} added.`);}catch(e){setStatus(e instanceof Error?e.message:'Could not add this board.');}finally{setBusy('');}}
 return <section className="settings-card" aria-labelledby="directory-title">
  <span className="settings-icon"><Users size={22}/></span><h2 id="directory-title">Employer board directory</h2>
  <p>Official employer boards (Greenhouse, Lever, Ashby, Workday and similar) that other GazeRadar users chose to share. Share your own from a job watch’s settings. Shared boards are not reviewed by GazeRadar; check the employer before applying.</p>
  <div className="watch-toolbar"><label className="search-control"><Search size={17}/><span className="sr-only">Search the directory</span><input type="search" placeholder="Search employers…" value={q} maxLength={60} onChange={e=>setQ(e.target.value)}/></label><label className="select-control"><span className="sr-only">Region</span><select value={region} onChange={e=>setRegion(e.target.value)}><option value="">All regions</option>{(data?.regions??[]).map(r=><option key={r} value={r}>{r}</option>)}</select></label></div>
  {data&&!data.boards.length&&<p className="field-hint">No shared boards match yet.</p>}
  <ul className="pack-list">{data?.boards.map(b=><li key={b.url}><span><a href={b.url} target="_blank" rel="noreferrer noopener">{b.name}</a><br/><small>{providerLabel(b.provider)}{b.region?` · ${b.region}`:''} · {b.jobs} listing{b.jobs===1?'':'s'} at last check</small></span><button type="button" className="btn small" disabled={!!busy||existing.includes(b.url)} onClick={()=>void follow(b)}>{existing.includes(b.url)?'Following':busy===b.url?'Adding…':'Watch'}</button></li>)}</ul>
  <p role="status" className="field-hint">{status}</p>
 </section>;
}
