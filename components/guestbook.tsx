'use client';

import {useEffect,useState} from 'react';
import type {GuestNote} from '@/lib/village-story';

export function Guestbook({token}:{token:string}){
 const [saved,setSaved]=useState<GuestNote|null>(null);
 const [message,setMessage]=useState('');
 const [signature,setSignature]=useState('');
 const [publicNote,setPublicNote]=useState(false);
 const [feedback,setFeedback]=useState('');
 const [busy,setBusy]=useState(false);
 const [ready,setReady]=useState(false);
 const [opened,setOpened]=useState(false);
 useEffect(()=>{
  if(!opened)return;
  const controller=new AbortController();
  fetch('/api/guestbook',{headers:{Authorization:'Bearer '+token},cache:'no-store',signal:controller.signal})
  .then(async res=>{
   if(!res.ok)throw Error();
   const data=await res.json() as {note:GuestNote|null};
   setSaved(data.note);
   setMessage(data.note?.message||'');
   setSignature(data.note?.signature||'');
   setPublicNote(data.note?.public||false);
   setReady(true);
  }).catch(()=>{if(!controller.signal.aborted)setFeedback('The guestbook couldn’t open. Reload your pass to try again.');});
  return()=>controller.abort();
 },[opened,token]);
 async function submit(action:'save'|'delete'){
  setBusy(true);
  setFeedback('');
  try{
   const res=await fetch('/api/guestbook',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
    body:JSON.stringify({action,message,signature,public:publicNote})});
   if(!res.ok)throw Error();
   const result=await res.json() as {note:GuestNote|null};
   setSaved(result.note);
   if(action==='delete'){setMessage('');setSignature('');setPublicNote(false);}
   setFeedback(action==='save'?(publicNote?'Note saved for Bhuvi to review before it appears on the wall.':'Your note is tucked away for Bhuvi.'):'Your note was removed.');
  }catch{setFeedback('Your note couldn’t be updated. Please try again.');}
  finally{setBusy(false);}
 }
 return <details className="summary-ticket village-guestbook" onToggle={e=>{if(e.currentTarget.open)setOpened(true);}}>
  <summary>Leave a note for Bhuvi</summary>
  {ready&&<form className="fields" onSubmit={e=>{e.preventDefault();void submit('save');}}>
   <label>Your note<textarea required minLength={2} maxLength={280} value={message} onChange={e=>setMessage(e.target.value)} placeholder="Advice for the new place, a memory, or just a little love."/></label>
   <label>Sign it, if you like<input maxLength={40} value={signature} onChange={e=>setSignature(e.target.value)} placeholder="Leave blank to stay anonymous"/></label>
   <label className="checkbox"><input type="checkbox" checked={publicNote} onChange={e=>setPublicNote(e.target.checked)}/> Bhuvi can share this note and signature on the public village wall after review.</label>
   <div className="flow-actions">
    <button className="button red-button" disabled={busy}>{saved?'Save changes':'Leave my note'}</button>
    {saved&&<button type="button" className="plain-link" disabled={busy} onClick={()=>{if(window.confirm('Remove your note from the guestbook?'))void submit('delete');}}>Remove note</button>}
   </div>
  </form>}
  {feedback&&<p role="status">{feedback}</p>}
 </details>;
}
