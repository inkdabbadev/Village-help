'use client';
import {useState} from 'react';
import Link from 'next/link';
import {CalendarPlus, CheckCircle2, Clipboard, Download, Infinity as InfinityIcon, MapPin, MessageCircle, Plus, Share2} from 'lucide-react';
import {calStamp,dateKey,dayLabel,timeLabel,type Crew} from '@/lib/domain';
import {Guestbook} from './guestbook';
import {AftermoveRoom} from './aftermove-room';
import {Confetti} from './confetti';
import {CrewBadge} from './crew-badge';
import {PassportBook} from './passport-book';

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
 <header className="pass-header">
  <p className="eyebrow"><CheckCircle2 size={18}/> {crew.number+(demo?' · Local preview':'')}</p>
  <h1 tabIndex={-1}>{fresh?'You’re part of the village.':'Village Passport'}</h1>
  <p>{fresh?<>Thanks for making life a little lighter, {crew.name}.</>:<>Every stop you’re helping with, {crew.name}.</>}</p>
  {fresh&&<Confetti/>}
 </header>
 <div className="pass-desk">
  <PassportBook crew={crew} portrait={card('portrait')} addHref={base+'/book'}/>
  <div className="pass-id">
   {previewFailed?<p className="callout">Your place is saved. Use the download button to try your pass again.</p>:
    <CrewBadge key={String(crew.photo)} src={card('pass')+'&inline=1'} onError={()=>setPreviewFailed(true)}/>}
  </div>
 </div>
 <div className="pass-ledger">
  <section id="crew-timings" aria-labelledby="timings-title"><div className="ledger-head"><h2 id="timings-title">Your crew timings</h2><Link href={base+'/book'} className="button outline"><Plus size={18}/> Add another time</Link></div>
  <ol className="timings">{crew.bookings.map(b=><li key={b.id} data-status={b.status} style={{'--accent':b.color} as React.CSSProperties}>
   <p className="timing-day">{b.start?<><strong>{Number(dateKey(b.start).slice(-2))}</strong><span>{dayLabel(b.start).replace(/\d+/,'').replace(/\s+/g,' ').replace(' ,',',')}</span></>:<InfinityIcon size={46} aria-hidden="true"/>}</p>
   <div><h3>{b.mission}</h3>
    <p><strong>{b.start&&b.end?timeLabel(b.start)+'–'+timeLabel(b.end):'Flexible remote support'}</strong> · {b.location}</p>
    {b.address&&<p>{b.address}</p>}{b.instructions&&<p>{b.instructions}</p>}
    <div className="ticket-links">
    {b.maps&&/^https:\/\//i.test(b.maps)&&<a href={b.maps} target="_blank" rel="noreferrer" className="plain-link"><MapPin size={17}/> Open map</a>}
    {b.group&&/^https:\/\//i.test(b.group)&&<a href={b.group} target="_blank" rel="noreferrer" className="plain-link">Join WhatsApp group</a>}
    {b.start&&b.end&&b.status!=='cancelled'&&<>
     <a className="plain-link" href={card('pass')+'&booking='+b.id}><Download size={17}/> Pass for this booking</a>
     <a className="plain-link" href={'/api/calendar?key='+token+'&booking='+b.id}><CalendarPlus size={17}/> Add to my calendar</a>
     <a className="plain-link" href={'https://calendar.google.com/calendar/render?'+new URLSearchParams({action:'TEMPLATE',text:b.mission+' · The Village Crew',dates:calStamp(b.start)+'/'+calStamp(b.end),ctz:'Asia/Kolkata',location:b.location})} target="_blank" rel="noreferrer">Google Calendar</a>
    </>}
    </div>
   </div>
   <p className="timing-status"><span className="tag">{b.status.replaceAll('_',' ')}</span><span>BK-{String(b.number).padStart(4,'0')}</span></p>
  </li>)}</ol>
  </section>
  <section className="pass-actions" aria-labelledby="take-title"><h2 id="take-title">Take it with you</h2>
   <button className="button red-button" disabled={working} onClick={()=>download('pass')}><Download size={19}/> Download private pass</button>
   <button className="button outline" disabled={working} onClick={()=>download('story',true)}><Share2 size={19}/> Share story pass</button>
   <button className="button outline" disabled={working} onClick={()=>download('story')}><Download size={19}/> Download story card</button>
   {fresh&&<Link href={base} className="button outline">Open your private schedule</Link>}
   <button className="plain-link" onClick={async()=>{try{await navigator.clipboard.writeText(location.origin+base);setMessage('Private link copied. Keep it somewhere safe.');}catch{setMessage('Open your schedule, then copy the link from your browser.');}}}><Clipboard size={17}/> Copy private link</button>
   <a className="plain-link" href={'https://wa.me/?text='+encodeURIComponent(text)} target="_blank" rel="noreferrer"><MessageCircle size={17}/> Share the news on WhatsApp</a>
   <p className="fine">Keep your link and check-in pass private. The story card is the one to share.</p>
   {message&&<p className="callout" role="status">{message}</p>}
  </section>
 </div>
 <AftermoveRoom token={token} name={crew.name} identity={crew.designation}/>
 <div className="pass-extras">
  <Guestbook token={token}/>
  <div className="summary-ticket"><h3>WhatsApp</h3><p>{delivered?'Your crew ID card has been delivered on WhatsApp.':pending?'Your crew ID card is on its way to your WhatsApp.':crew.bookings.some(b=>b.whatsapp==='uncertain'||b.whatsapp==='failed')?'We couldn’t confirm that your ID card reached WhatsApp. Download your pass here.':'Download your pass here. Sending it on WhatsApp is manual.'}</p>
  {owner&&!pending&&!delivered&&<a href={'https://wa.me/'+owner.replace(/\D/g,'')+'?text='+encodeURIComponent('Hi Bhuvi! I’ve joined The Village Crew as '+crew.number+' ('+crew.name+'). See you soon!')} className="button outline" target="_blank" rel="noreferrer"><MessageCircle size={17}/> Message Bhuvi</a>}</div>
  {!fresh&&<details className="summary-ticket"><summary>Privacy and preferences</summary><div className="privacy-actions">
   <button className="plain-link" disabled={working} onClick={()=>change('consent',!crew.consent)}>{crew.consent?'Turn off':'Turn on'} WhatsApp updates</button>
   {crew.photo&&<button className="plain-link" disabled={working} onClick={()=>change('photo')}>Remove my photo</button>}
   <button className="plain-link red" disabled={working} onClick={()=>change('delete')}>Delete my personal data</button>
  </div></details>}
 </div>
 </>;
}
