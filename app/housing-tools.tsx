'use client';
import {useCallback,useEffect,useState} from 'react';
import {ClipboardPaste,Copy,MailPlus,RefreshCw} from 'lucide-react';
import type {SharedListing} from '../lib/native-links';
type Api=<T=Record<string,unknown>>(path:string,method?:string,body?:unknown)=>Promise<T>;
const when=(n:number|null)=>n?new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}).format(n):'';

// Paste a link, the listing text, or both. Also opened by the iPhone share shortcut (gazeradar://add?url=…).
export function AddListing({signedIn,api,share,done}:{signedIn:boolean;api:Api;share?:SharedListing|null;done:()=>Promise<void>}){
 const [url,setUrl]=useState(share?.url??''),[text,setText]=useState(share?.text??''),[busy,setBusy]=useState(false),[status,setStatus]=useState(''),[error,setError]=useState('');
 async function submit(e:React.FormEvent){
  e.preventDefault();setBusy(true);setStatus('');setError('');
  try{const r=await api<{home:{title:string}}>('homes','POST',{url,text});setStatus(`Added “${r.home.title}” to your saved homes.`);setUrl('');setText('');await done();}
  catch(err){setError(err instanceof Error?err.message:'Could not add this listing.');}finally{setBusy(false);}
 }
 return <section className="settings-card" id="add-listing" aria-labelledby="add-listing-title">
  <span className="settings-icon"><ClipboardPaste size={22}/></span><h2 id="add-listing-title">Add a listing</h2>
  <p>Found a place on Facebook Marketplace, Kijiji or a landlord’s page? Paste its link, its text, or both. GazeRadar saves it with the price, bedrooms and other details it can read, so you can compare it and track viewings.</p>
  {share&&<p className="field-hint" role="status">Shared listing ready. Check the details, then add it.</p>}
  <form className="stack-form" onSubmit={submit}>
   <label>Listing link<input type="url" inputMode="url" name="listing-url" value={url} onChange={e=>setUrl(e.target.value)} placeholder="https://…" maxLength={2000}/></label>
   <label>Listing text <small>Optional</small><textarea name="listing-text" rows={4} maxLength={20000} value={text} onChange={e=>setText(e.target.value)} placeholder="Paste the description: price, bedrooms, address, what’s included…"/></label>
   <button className="btn primary" disabled={busy||!signedIn||(!url.trim()&&text.trim().length<20)}>{busy?'Adding…':'Add to my list'}</button>
   <span className="field-hint" role="status">{status}</span>{error&&<p className="form-error" role="alert">{error}</p>}
  </form>
  <details className="source-guide"><summary>Share listings from your iPhone</summary>
   <p>Make a one-time shortcut, then tap Share → <strong>Add to GazeRadar</strong> in Safari, Facebook, Kijiji or any app.</p>
   <ol className="steps">
    <li>Open the <strong>Shortcuts</strong> app and tap <strong>+</strong> to start a new shortcut.</li>
    <li>Open the shortcut’s details and turn on <strong>Show in Share Sheet</strong>. Let it receive <strong>URLs</strong> and <strong>Text</strong>.</li>
    <li>Add the action <strong>URL Encode</strong>. It encodes the shared input.</li>
    <li>Add the action <strong>Open URLs</strong> and type <code>gazeradar://add?url=</code>, then insert the <strong>URL Encoded Text</strong> variable right after it.</li>
    <li>Name the shortcut <strong>Add to GazeRadar</strong>. Sharing a listing now opens this form with the link filled in.</li>
   </ol>
   <p className="field-hint">The GazeRadar app has to be installed (TestFlight build from December 2026 or later). On a computer, add <code>?add=</code> and the link to the GazeRadar address instead.</p>
  </details>
 </section>;
}

type Inbox={address:string|null;domain:string|null;lastReceived:number|null;lastSubject:string|null;confirm:{code:string|null;link:string|null;at:number}|null};
// A private forwarding address for the listing alerts people already get by email.
export function AlertInbox({signedIn,api}:{signedIn:boolean;api:Api}){
 const [inbox,setInbox]=useState<Inbox|null>(null),[busy,setBusy]=useState(false),[status,setStatus]=useState(''),[error,setError]=useState('');
 const load=useCallback(async()=>{if(!signedIn)return;try{setInbox(await api<Inbox>('inbound'));}catch(e){setError(e instanceof Error?e.message:'Could not load your alert address.');}},[api,signedIn]);
 // Loads the address status from the API once the section is visible.
 // eslint-disable-next-line react-hooks/set-state-in-effect
 useEffect(()=>{void load();},[load]);
 async function claim(rotate:boolean){
  if(rotate&&!window.confirm('Replace your forwarding address? The old one stops working right away, so update your email forwarding afterwards.'))return;
  setBusy(true);setError('');try{setInbox(await api<Inbox>('inbound','POST',{rotate}));setStatus(rotate?'New address ready. Update your forwarding rule.':'Your forwarding address is ready.');}catch(e){setError(e instanceof Error?e.message:'Could not create the address.');}finally{setBusy(false);}
 }
 async function copy(){if(!inbox?.address)return;try{await navigator.clipboard.writeText(inbox.address);setStatus('Address copied.');}catch{setStatus('Select the address and copy it.');}}
 return <section className="settings-card" aria-labelledby="alert-inbox-title">
  <span className="settings-icon"><MailPlus size={22}/></span><h2 id="alert-inbox-title">Listing alerts by email</h2>
  <p>Keep your saved-search alerts from REALTOR.ca, Kijiji and rental sites, and forward them here. GazeRadar reads each listing in the email, matches it to your preferences and alerts you. It works for sites that block automated checks, because the alerts come to you.</p>
  {!signedIn?<p className="field-hint">Sign in to get your private forwarding address.</p>:!inbox?<p className="field-hint">Loading…</p>:!inbox.domain?<p className="field-hint">Email forwarding isn’t switched on for this GazeRadar server yet. The owner can enable it with Cloudflare Email Routing (see the README).</p>:!inbox.address?<button className="btn primary" disabled={busy} onClick={()=>void claim(false)}>{busy?'Creating…':'Get my forwarding address'}</button>:<>
   <div className="address-row"><code>{inbox.address}</code><button type="button" className="btn small" onClick={()=>void copy()}><Copy size={14}/>Copy</button></div>
   <p className="field-hint">{inbox.lastReceived?`Last email: ${when(inbox.lastReceived)}${inbox.lastSubject?` · “${inbox.lastSubject}”`:''}`:'No emails received yet.'}</p>
   {inbox.confirm&&<div className="feed-hint"><span>Gmail sent a forwarding confirmation{inbox.confirm.code?<> — code <strong>{inbox.confirm.code}</strong></>:''}. {inbox.confirm.link?<a className="text-link" href={inbox.confirm.link} target="_blank" rel="noreferrer noopener">Open Gmail’s confirmation link</a>:'Enter the code in Gmail’s forwarding settings.'}</span></div>}
   <details className="source-guide"><summary>Set up forwarding in Gmail</summary><ol className="steps">
    <li>On a computer, open Gmail → Settings → <strong>Forwarding and POP/IMAP</strong> → <strong>Add a forwarding address</strong>, and paste the address above.</li>
    <li>Gmail sends a confirmation email to this address. Its code appears here within a minute; enter it in Gmail.</li>
    <li>Search Gmail for one of your listing alerts, choose <strong>Create filter</strong> from the search options, tick <strong>Forward it to</strong> and pick this address. Repeat for each alert sender.</li>
   </ol><p className="field-hint">Only listing details are kept, never the whole email. Up to 60 emails a day.</p></details>
   <button type="button" className="text-link" disabled={busy} onClick={()=>void claim(true)}><RefreshCw size={13}/> Replace this address</button>
  </>}
  <p className="field-hint" role="status">{status}</p>{error&&<p className="form-error" role="alert">{error}</p>}
 </section>;
}
