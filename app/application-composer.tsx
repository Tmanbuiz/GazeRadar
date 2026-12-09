'use client';
import {useState} from 'react';
import type {Job} from '../lib/matching';
import type {JobProfile} from '../lib/preferences';
import ApplicationSend from './application-send';
import {readCV} from '../lib/cv-reader';
import {applicationDraft} from '../lib/application-draft';
export default function ApplicationComposer({job,profile}:{job:Job;profile:JobProfile}){
 const [attachment,setAttachment]=useState<File|null>(null);
 const [cv,setCV]=useState(''),[name,setName]=useState(''),[format,setFormat]=useState<'email'|'short'>('email'),[busy,setBusy]=useState(false),[status,setStatus]=useState(''),[subject,setSubject]=useState(''),[body,setBody]=useState('');
 const [description,setDescription]=useState(job.description||'');
 const [aiConsent,setAiConsent]=useState(false),[aiBusy,setAiBusy]=useState(false),[provider,setProvider]=useState('');
 const [title,setTitle]=useState(job.title||''),[company,setCompany]=useState(job.company||'');
 const sourceJob={...job,title,company,description};
 const basis=applicationDraft(sourceJob,profile,cv,name,format);
 async function aiDraft(){
  setAiBusy(true);setStatus('');
  try{
   const r=await fetch('/api/applications/draft',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({title,company,description:basis.description||description,name,highlights:basis.evidence,format})});
   const d=await r.json() as {body?:string;provider?:string;error?:string};
   if(!r.ok||!d.body)throw new Error(d.error||'The AI draft could not be created.');
   setSubject(basis.subject);setBody(d.body);setProvider(d.provider||'AI');
   setStatus('AI draft ready. Check every sentence against your real experience, replace anything that is not accurate, then decide whether to send it.');
  }catch(e){setStatus(e instanceof Error?e.message:'The AI draft could not be created.');}
  finally{setAiBusy(false);}
 }
 async function copy(text:string){try{await navigator.clipboard.writeText(text);setStatus('Copied. Review it before sending to the employer.');}catch{setStatus('Copy was unavailable. Select the text and copy it manually.');}}
 return <details className="application-composer"><summary>Compose employer message</summary><p>Create an editable draft for this job using your reviewed skills and relevant lines from your CV. You choose whether to copy it or review and send it from your connected email.</p>
 <details><summary>Job description used</summary><p className="draft-source">{basis.description||'This source did not provide a readable description. Paste the full description below before composing.'}</p></details>
 <label>Job title<input maxLength={200} value={title} onChange={e=>setTitle(e.target.value)}/></label><label>Employer<input maxLength={200} value={company} onChange={e=>setCompany(e.target.value)}/></label>
 <label>Job description<textarea rows={5} maxLength={50000} value={description} onChange={e=>setDescription(e.target.value)} placeholder="Paste the employer’s full job description if it is missing or incomplete."/></label>
 <label>Your name<input maxLength={120} value={name} onChange={e=>setName(e.target.value)} autoComplete="name"/></label>
 <label>CV for this draft<input type="file" accept=".pdf,.docx,.txt" disabled={busy} onChange={async e=>{const file=e.target.files?.[0];e.target.value='';if(!file)return;setAttachment(file);setBusy(true);try{setCV((await readCV(file)).slice(0,50000));setStatus('CV read on this device. Review the text below.');}catch(err){setStatus(err instanceof Error?err.message:'Unable to read the CV. Paste the text below.');}finally{setBusy(false);}}}/></label>
 <label>CV text or verified experience<textarea rows={6} maxLength={50000} value={cv} onChange={e=>setCV(e.target.value)} placeholder="Paste your CV or upload it above. This text stays in this open page."/></label>
 <label>Message format<select value={format} onChange={e=>setFormat(e.target.value as 'email'|'short')}><option value="email">Application email</option><option value="short">Short employer message</option></select></label>
 <p className="field-hint">Matched reviewed skills: {basis.skills.join(', ')||'None identified in the available job description'}. Drafting is local. Sending uploads only your selected CV file and reviewed message. CV text clears when this Jobs view is closed or refreshed. Preferred job titles are not treated as experience.</p>
 <button type="button" className="btn secondary" disabled={busy} onClick={()=>{const d=applicationDraft(sourceJob,profile,cv,name,format);setSubject(d.subject);setBody(d.body);setProvider('');setStatus('Draft prepared. Check every claim, replace [Your name], and review your CV attachment before sending.');}}>Prepare draft</button>
 <div className="ai-draft"><label className="check-label"><input type="checkbox" checked={aiConsent} onChange={e=>setAiConsent(e.target.checked)}/>Tailor the draft with AI</label>
  <span className="field-hint">Sends the job title, employer and description, your saved job titles and skills, your name and {basis.evidence.length?`these ${basis.evidence.length} CV line${basis.evidence.length===1?'':'s'}`:'no CV lines'} to the AI service to write a draft. Your CV file is not sent. Nothing goes to the employer until you send it yourself.</span>
  {basis.evidence.length>0&&<ul className="field-hint">{basis.evidence.map((e,n)=><li key={n}>{e}</li>)}</ul>}
  <button type="button" className="btn secondary" disabled={!aiConsent||aiBusy||busy||!title} onClick={()=>void aiDraft()}>{aiBusy?'Drafting…':'Draft with AI'}</button></div>
 {body&&<><label>Subject<input maxLength={500} value={subject} onChange={e=>setSubject(e.target.value)}/></label><button type="button" className="btn small" onClick={()=>void copy(subject)}>Copy subject</button><label>Message<textarea rows={12} value={body} onChange={e=>setBody(e.target.value)}/></label><div className="draft-actions"><button type="button" className="btn primary" onClick={()=>void copy(body)}>Copy message</button><button type="button" className="btn secondary" onClick={()=>{setCV('');setAttachment(null);setBody('');setSubject('');setName('');setStatus('Draft and CV text cleared.');}}>Clear draft & CV</button></div><ApplicationSend subject={subject} body={body} title={title} jobUrl={job.url} attachment={attachment}/></>}
 <p className="field-hint" role="status">{status}</p>{provider&&body&&<p className="field-hint">Drafted with {provider}. AI can misstate details; the instructions forbid invented experience, but you are responsible for every claim.</p>}<p className="field-hint">Template-based drafting uses only matching skills and quoted CV lines. Check the original listing and application instructions before sending. It does not verify licences, work eligibility or experience.</p>
 </details>;
}
