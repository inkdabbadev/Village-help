'use client';
import {useState} from 'react';
import Link from 'next/link';
import {CalendarPlus, CheckCircle2, Clipboard, Download, Heart, MapPin, MessageCircle, Plus, Share2} from 'lucide-react';
import {calStamp,slotLabel,type Crew} from '@/lib/domain';
import {Boxu} from './brand';
import {Guestbook} from './guestbook';

export function PassPanel({crew:initial,token,fresh,demo,owner}:{crew:Crew;token:string;fresh?:boolean;demo?:boolean;owner?:string}){
 const [crew,setCrew]=useState(initial),[message,setMessage]=useState(''),[working,setWorking]=useState(false),[removed,setRemoved]=useState(false);
 const [previewFailed,setPreviewFailed]=useState(false);
 const base='/manage/'+token;
 const card=(variant:string)=>'/api/card?variant='+variant+'&key='+token;
 const text='I’m part of the village for The Great Bhuvi Move! — '+crew.name;
 async function download(variant:string,share=false){
  setWorking(true);setMessage('');
  try{
   const res=await fetch(card(variant));if(!res.ok)throw new Error('card');
   if(variant==='pass')setPreviewFailed(false);
   const blob=await res.blob();
   const filename=crew.number+'-'+(variant==='story'?'story':'private-pass')+'.png';
   const file=new File([blob],filename,{type:'image/png'});
   if(share&&navigator.canShare?.({files:[file]})){
    try{await navigator.share({files:[file],title:'The Village Crew',text});return;}
    catch(error){if((error as Error).name==='AbortError')return;}
   }
   const url=URL.createObjectURL(blob),link=document.createElement('a');
   link.href=url;link.download=filename;link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
   if(share)setMessage('Your story pass is downloaded. Open WhatsApp and attach it from your photos or files.');
  }catch(error){if((error as Error).name!=='AbortError')setMessage('Your booking is saved. The card couldn’t be prepared just now. Try downloading again.');}
  finally{setWorking(false);}
 }
 async function change(action:string,value?:boolean){
  if(!window.confirm(action==='delete'?'Delete your personal details, remove your photos and cancel active bookings?':action==='photo'?'Remove your photo from your crew cards?':value?'Turn on WhatsApp updates for future bookings?':'Turn off WhatsApp booking updates?'))return;
  setWorking(true);setMessage('');
  try {
   const response=await fetch('/api/manage',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({action,value})});
   const data=await response.json();
   if(!response.ok)throw new Error(data.error);
   if(data.crew)setCrew(data.crew);else setRemoved(true);
   setMessage(action==='photo'?'Your crew pass now uses Boxu.':'Your preferences have been saved.');
  }catch(error){setMessage((error as Error).message||'Could not update your profile.');}
  finally{setWorking(false);}
 }
 if(removed)return <div className="callout"><h1>Your profile was removed.</h1><p>Your active timings have been cancelled.</p><Link href="/" className="button outline">Back to the village</Link></div>;
 const pending=crew.bookings.some(b=>b.whatsapp==='queued'||b.whatsapp==='accepted'||b.whatsapp==='sent');
 const delivered=crew.bookings.some(b=>b.whatsapp==='delivered'||b.whatsapp==='read');
 return <>
 <div className="pass-header">
  <div><p className="eyebrow"><CheckCircle2 size={16}/> {crew.number+(demo?' · LOCAL PREVIEW':'')}</p><h1 tabIndex={-1}>{fresh?<>You’re part of <em>the village.</em></>:<>Your village <em>schedule.</em></>}</h1><p>{fresh?'Thanks for making life a little lighter, '+crew.name+'.':'Hello, '+crew.name+'. Here’s where you’re lending a hand.'}</p></div><Boxu happy className={fresh?'celebrate':''}/>
 </div>
 <div className="flow-grid">
  <div className="flow-form"><h2>Your crew timings</h2>
  {crew.bookings.map(b=><article key={b.id} className="booking-ticket" style={{'--accent':b.color} as React.CSSProperties}>
   <div className="ticket-heading"><div><p className="eyebrow"><MapPin size={14}/> {b.location} · BK-{String(b.number).padStart(4,'0')}</p><h3>{b.mission}</h3></div><span className="tag">{b.status.replaceAll('_',' ')}</span></div>
   <p><strong>{slotLabel(b.start,b.end)}</strong></p>
   {b.address&&<p>{b.address}</p>}{b.instructions&&<p>{b.instructions}</p>}
   <div className="ticket-links">
   {b.maps&&/^https:\/\//i.test(b.maps)&&<a href={b.maps} target="_blank" rel="noreferrer" className="plain-link">Open map</a>}
   {b.group&&/^https:\/\//i.test(b.group)&&<a href={b.group} target="_blank" rel="noreferrer" className="plain-link">Join WhatsApp group</a>}
   {b.start&&b.end&&b.status!=='cancelled'&&<>
    <a className="plain-link" href={card('pass')+'&booking='+b.id}><Download size={16}/> Pass for this booking</a>
    <a className="plain-link" href={'/api/calendar?key='+token+'&booking='+b.id}><CalendarPlus size={16}/> Add to my calendar</a>
    <a className="plain-link" href={'https://calendar.google.com/calendar/render?'+new URLSearchParams({action:'TEMPLATE',text:b.mission+' · The Village Crew',dates:calStamp(b.start)+'/'+calStamp(b.end),ctz:'Asia/Kolkata',location:b.location})} target="_blank" rel="noreferrer">Google Calendar</a>
   </>}
   </div>
  </article>)}
  <Link href={base+'/book'} className="button outline"><Plus size={18}/> Add another time</Link>
  </div>
  <aside className="flow-side">
  <div className="summary-ticket pass-actions"><p className="eyebrow">{crew.number}</p><h3>{crew.designation}</h3>
   {!previewFailed&&(
    // eslint-disable-next-line @next/next/no-img-element
    <img key={String(crew.photo)} className="printed-pass" src={card('pass')+'&inline=1'} width={840} height={1176} alt="Your printed crew pass" onError={()=>setPreviewFailed(true)}/>
   )}
   {previewFailed&&<p className="fine">Your place is saved. Use the download button to try your pass again.</p>}
   <button className="button red-button" disabled={working} onClick={()=>download('pass')}><Download size={18}/> Download private pass</button>
   <button className="button outline" disabled={working} onClick={()=>download('story')}><Download size={18}/> Download story card</button>
   <button className="button outline" disabled={working} onClick={()=>download('story',true)}><Share2 size={18}/> Share story pass</button>
   <a className="plain-link" href={'https://wa.me/?text='+encodeURIComponent(text)} target="_blank" rel="noreferrer"><MessageCircle size={17}/> Share the news on WhatsApp</a>
   <button className="plain-link" onClick={async()=>{try{await navigator.clipboard.writeText(location.origin+base);setMessage('Private link copied. Keep it somewhere safe.');}catch{setMessage('Open your schedule, then copy the link from your browser.');}}}><Clipboard size={17}/> Copy private link</button>
   {fresh&&<Link href={base} className="plain-link">Open your private schedule</Link>}
   <p className="fine"><Heart size={14}/> Choose WhatsApp from your share menu. Keep your link and check-in pass private.</p>
  </div>
  <div className="summary-ticket"><h3>WhatsApp</h3><p>{delivered?'WhatsApp confirmed delivery.':pending?'Automatic delivery is in progress.':crew.bookings.some(b=>b.whatsapp==='uncertain')?'Automatic delivery could not be confirmed. Download your pass here.':'Download your pass here. Sending it on WhatsApp is manual.'}</p>
  {owner&&!pending&&!delivered&&<a href={'https://wa.me/'+owner.replace(/\D/g,'')+'?text='+encodeURIComponent('Hi Bhuvi! I’ve joined The Village Crew as '+crew.number+' ('+crew.name+'). See you soon!')} className="button outline" target="_blank" rel="noreferrer"><MessageCircle size={17}/> Message Bhuvi</a>}</div>
  {!fresh&&<details className="summary-ticket"><summary>Privacy and preferences</summary><div className="privacy-actions">
   <button className="plain-link" disabled={working} onClick={()=>change('consent',!crew.consent)}>{crew.consent?'Turn off':'Turn on'} WhatsApp updates</button>
   {crew.photo&&<button className="plain-link" disabled={working} onClick={()=>change('photo')}>Remove my photo</button>}
   <button className="plain-link red" disabled={working} onClick={()=>change('delete')}>Delete my personal data</button>
  </div></details>}
  <Guestbook token={token}/>
  {message&&<p className="callout" role="status">{message}</p>}
  </aside>
 </div>
 </>;
}
