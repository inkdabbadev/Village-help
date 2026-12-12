'use client';

import {useState} from 'react';
import type {GuestbookReview} from '@/lib/village-story';

export function GuestbookDesk({initial}:{initial:GuestbookReview[]}){
 const [notes,setNotes]=useState(initial);
 const [feedback,setFeedback]=useState('');
 const [busy,setBusy]=useState(false);
 async function review(action:'approve'|'hide',member:string){
  setBusy(true);
  setFeedback('');
  try{
   const res=await fetch('/api/hq/guestbook',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,member})});
   if(!res.ok)throw Error();
   const result=await res.json() as {notes:GuestbookReview[]};
   setNotes(result.notes);
   setFeedback(action==='approve'?'Note published.':'Note removed from the wall.');
  }catch{setFeedback('The note could not be updated.');}
  finally{setBusy(false);}
 }
 return <>
  {feedback&&<p role="status">{feedback}</p>}
  {notes.length===0&&<p>There are no notes yet.</p>}
  <div className="crew-grid">{notes.map(note=><article key={note.member} className="summary-ticket">
   <p className="eyebrow">{note.public?(note.approved?'On the wall':'Awaiting review'):'Private note'}</p>
   <h3>{note.signature||'Anonymous'}</h3>
   <p>{note.message}</p>
   {note.public&&<button className="button outline" disabled={busy} onClick={()=>review(note.approved?'hide':'approve',note.member)}>{note.approved?'Remove from wall':'Publish on wall'}</button>}
  </article>)}</div>
 </>;
}
