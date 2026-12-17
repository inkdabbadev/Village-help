'use client';
import {useEffect,useMemo,useRef,useState} from 'react';
import Link from 'next/link';
import {Check, Clock3, MapPin, Package, Shuffle, Ticket, X} from 'lucide-react';
import {contiguousSlots,dateKey,dayLabel,dayPart,dayParts,designations,halfHour,sameInstant,slotLabel,timeLabel,type Catalogue,type Crew,type Selection} from '@/lib/domain';
import {Boxu} from './brand';
import {PhotoBooth} from './photo-booth';
import {PassPanel} from './pass-panel';

export function Flow({initial,initialMission,onExit,existing,token,referral}:{initial:Catalogue;initialMission?:string;onExit?:()=>void;existing?:Crew;token?:string;referral?:string}){
 const [data,setData]=useState(initial),[mission,setMission]=useState(initialMission||initial.missions[0]?.id||'');
 const [loc,setLoc]=useState(''),[duration,setDuration]=useState(2),[custom,setCustom]=useState(false);
 const [day,setDay]=useState(''),[start,setStart]=useState<string|null>(null),[remote,setRemote]=useState(true),[pickedPart,setPickedPart]=useState('');
 const [items,setItems]=useState<Selection[]>([]),[step,setStep]=useState(1);
 const [name,setName]=useState(''),[phone,setPhone]=useState('+91 '),[designation,setDesignation]=useState<string|null>(null);
 const [notes,setNotes]=useState(''),[skills,setSkills]=useState(''),[extra,setExtra]=useState('');
 const [consent,setConsent]=useState(false),[share,setShare]=useState(false),[photo,setPhoto]=useState<Blob|null>(null);
 const [error,setError]=useState(''),[busy,setBusy]=useState(false),[requestId,setRequestId]=useState('');
 const [joined,setJoined]=useState(false);
 const [result,setResult]=useState<{crew:Crew;token:string;owner?:string}|null>(null),[photoError,setPhotoError]=useState(false);
 const journey=useRef<HTMLElement>(null);
 const m=data.missions.find(m=>m.id===mission),location=data.locations.find(l=>l.id===m?.location_id);
 const allSlots=useMemo(()=>data.slots[mission]||[],[data,mission]);
 const selectedDay=day||data.days.find(d=>allSlots.some(s=>dateKey(s.start)===d&&s.remaining>0&&['available','limited','urgent'].includes(s.state)))||data.days[0];
 const slots=allSlots.filter(s=>dateKey(s.start)===selectedDay);
 const block=start?contiguousSlots(allSlots,start,duration):[];
 const current=location?.remote&&remote?{mission,start:null,end:null}:block.length?{mission,start:block[0].start,end:block.at(-1)!.end}:null;
 const itemLabel=(t:Selection)=>data.missions.find(x=>x.id===t.mission)?.designation||'Crew timing';
 const suggestion=(new Set(items.map(i=>i.mission)).size>1?'Professional Everything Person':data.missions.find(m=>m.id===items[0]?.mission)?.designation)||m?.designation||designations[0];
 const fullDesignation=existing?.designation??designation??suggestion;
 async function refresh(){
  try{
   const r=await fetch('/api/catalogue',{cache:'no-store'});
   if(r.ok){const latest=await r.json() as Catalogue;setData(latest);return latest;}
  }catch{/* Continue with the last successful availability response. */}
 }
 useEffect(()=>{
  if(step!==1||result)return;
  const timer=setInterval(()=>{void refresh();},20000);
  return ()=>clearInterval(timer);
 },[step,result]);
 useEffect(()=>{journey.current?.querySelector('h1')?.focus({preventScroll:true});},[step,result]);
 function go(n:number){setError('');setJoined(false);setStep(n);window.scrollTo({top:0,behavior:'instant'});}
 function changeMission(value:string){setMission(value);setStart(null);setDay('');setPickedPart('');setRemote(true);setError('');}
 function add(next:boolean){
  if(!current&&!items.length){setError('Choose an available time first.');return;}
  if(current&&!items.some(t=>t.mission===current.mission&&sameInstant(t.start,current.start)&&sameInstant(t.end,current.end))){
   if(items.length>=12){setError('You can reserve up to twelve bookings at once.');return;}
   if(current.start&&current.end&&items.some(t=>t.start&&t.end&&Date.parse(t.start)<Date.parse(current.end!)&&Date.parse(t.end)>Date.parse(current.start!))){
    setError('These bookings overlap. Pick a different time.');return;
   }
   setItems([...items,current]);
  }
  if(!next){setStart(null);setError('');return;}
  go(existing?3:2);
 }
 async function upload(key:string){
  if(!photo)return;
  const form=new FormData();form.set('photo',photo,'portrait.jpg');form.set('share',share?'1':'0');
  const res=await fetch('/api/manage',{method:'POST',headers:{Authorization:'Bearer '+key},body:form,signal:AbortSignal.timeout(18000)});
  if(!res.ok)throw new Error('Photo upload failed');
  return (await res.json()).crew as Crew;
 }
 async function submit(again=false){
  setBusy(true);setError('');setJoined(false);
  const id=requestId||crypto.randomUUID();setRequestId(id);
  try {
   const res=await fetch('/api/register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
    id,token,again:again||undefined,referral:existing?undefined:referral,bookings:items,photoPending:Boolean(photo),profile:existing?undefined:{name,phone,designation:fullDesignation,notes,skills,extra,consent,sharePhoto:share}
   })});
   const response=await res.json();
   if(!res.ok) {
    if(response.joined){setJoined(true);return;}
    if(res.status===409){
     setRequestId('');setStep(1);setStart(null);
     const latest=await refresh();
     if(latest)setItems(saved=>saved.filter(t=>{
      if(!latest.missions.some(m=>m.id===t.mission))return false;
      if(!t.start||!t.end)return true;
      const blocks=(Date.parse(t.end)-Date.parse(t.start))/halfHour;
      return contiguousSlots(latest.slots[t.mission]||[],t.start,blocks).length===blocks;
     }));
     window.scrollTo({top:0,behavior:'instant'});
    } else if (res.status===400&&!existing) {setRequestId('');setStep(2);}
    setError(response.error||'Could not confirm your booking.');return;
   }
   let crew=response.crew as Crew;
   try{crew=await upload(response.token)||crew;}catch{setPhotoError(true);}
   setResult({crew,token:response.token,owner:response.owner});window.scrollTo({top:0,behavior:'instant'});
  }catch{setError('We lost the connection. Try again to safely check the same reservation.');}
  finally{setBusy(false);}
 }
 if(result)return <main ref={journey} className="wrap flow village-journey"><PassPanel key={String(result.crew.photo)} crew={result.crew} token={result.token} owner={result.owner} fresh demo={data.demo}/>
 {photoError&&<div className="callout">Your booking is saved. Boxu is on your pass until the photo uploads. <button className="button outline" disabled={busy} onClick={async()=>{setBusy(true);try{const crew=await upload(result.token);if(crew){setResult({...result,crew});setPhotoError(false);}}catch{setError('The photo still couldn’t upload.');}finally{setBusy(false);}}}>Retry photo</button>{error&&<p role="alert">{error}</p>}</div>}</main>;
 const timingButtons=slots.map(s=>{
  const enabled=contiguousSlots(allSlots,s.start,duration).length>0;
  const status=s.state==='urgent'&&enabled?'Help needed':s.state==='full'?'Fully booked':s.state==='limited'&&enabled?'1 spot':s.state==='elapsed'?'Past':s.state==='closed'?'Closed':enabled?null:'Short gap';
  return {enabled,part:dayPart(s.start),button:<button className={'slot '+s.state} key={s.start} disabled={!enabled} aria-pressed={sameInstant(start,s.start)} onClick={()=>{setStart(s.start);setError('');}}><strong>{timeLabel(s.start)}</strong>{status&&<small>{status}</small>}</button>};
 });
 const open=(name:string)=>timingButtons.filter(t=>t.enabled&&t.part===name).length;
 const part=pickedPart||['Morning','Afternoon','Evening','Late night'].find(open)||'Morning';
 const available=timingButtons.filter(t=>t.enabled&&t.part===part);
 const unavailable=timingButtons.filter(t=>!t.enabled&&t.part===part);
 return <main ref={journey} className="wrap flow village-journey booking-journey">
 <div className="flow-back">{onExit?<button className="plain-link" onClick={onExit}>Back to the crew</button>:<Link className="plain-link" href={'/manage/'+token}>My schedule</Link>}
 {data.demo&&<span className="eyebrow">Local preview</span>}</div>
 <ol className="progress" aria-label="Steps to join the crew">{['Crew timings','Your details','Crew pass'].map((label,i)=><li key={label} aria-current={step===i+1?'step':undefined} className={step>=i+1?'reached':''}><span>{step>i+1?<Check size={15}/>:i+1}</span>{label}</li>)}</ol>
 <div className="flow-grid"><div className="flow-form" key={step}>
 {step===1&&<>
  <h1 tabIndex={-1}>When can I <em>steal you?</em></h1>
  <p>Come at any hour, day or night. Just pick a time slot so I know when to expect you. All timings are in India Standard Time.</p>
  {error&&<p className="error" role="alert">{error} {items.length>0?'You can remove a saved timing with the ×.':''}</p>}
  <div className="fields two"><label>Where shall we meet?<select value={loc||location?.id||''} onChange={e=>{setLoc(e.target.value);changeMission(data.missions.find(m=>m.location_id===e.target.value)?.id||'');}}>{data.locations.map(l=><option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
  <label>What’s your superpower?<select value={mission} onChange={e=>changeMission(e.target.value)}><option value="" disabled>Choose a crew identity</option>{data.missions.filter(x=>x.location_id===(loc||location?.id)).map(m=><option key={m.id} value={m.id}>{m.designation}</option>)}</select></label></div>
  {location?.remote&&<label className="checkbox"><input type="checkbox" checked={remote} onChange={e=>{setRemote(e.target.checked);setStart(null);}}/> I can help remotely on a flexible schedule</label>}
  {(!location?.remote||!remote)&&<>
   <h3>Choose a date</h3><div className="location-tabs date-tickets">{data.days.map(d=><button key={d} aria-label={dayLabel(d,true)} aria-pressed={d===selectedDay} onClick={()=>{setDay(d);setStart(null);setPickedPart('');}}><span>{new Intl.DateTimeFormat('en-IN',{weekday:'short',timeZone:'Asia/Kolkata'}).format(new Date(d+'T12:00:00+05:30'))}</span><strong>{Number(d.slice(-2))}</strong><span>{new Intl.DateTimeFormat('en-IN',{month:'short',timeZone:'Asia/Kolkata'}).format(new Date(d+'T12:00:00+05:30'))}</span></button>)}</div>
   <h3>How long can you stay?</h3><div className="location-tabs">{[[1,'30 min'],[2,'1 hour'],[4,'2 hours'],[6,'3 hours']].map(([n,label])=><button key={n} aria-pressed={!custom&&duration===n} onClick={()=>{setCustom(false);setDuration(+n);}}>{label}</button>)}<button aria-pressed={custom} onClick={()=>setCustom(!custom)}>Custom</button></div>
   {custom&&<label className="custom-field">Number of 30-minute blocks <input type="number" min={1} max={24} value={duration} onChange={e=>setDuration(Math.max(1,Math.min(24,+e.target.value)))}/></label>}
   <h3>Pick your time slot</h3>
   <div className="day-parts" role="group" aria-label="Time of day">{dayParts.map(p=><button type="button" key={p.name} aria-pressed={part===p.name} disabled={!open(p.name)} onClick={()=>setPickedPart(p.name)}><strong>{p.name}</strong><span>{p.hours}</span></button>)}</div>
   {available.length?<div className="slot-grid">{available.map(t=>t.button)}</div>:<p className="callout">No open slots at this time of day for that long a stay. Try another time of day, another date or a shorter stay.</p>}
   {unavailable.length>0&&<details className="unavailable-timings"><summary>Show unavailable timings</summary><div className="slot-grid">{unavailable.map(t=>t.button)}</div></details>}
  </>}
  <div className="flow-actions"><button className="button red-button" disabled={!current&&!items.length} onClick={()=>add(true)}><Ticket size={17}/> Count me in</button>{current&&<button className="button outline" onClick={()=>add(false)}>Add another time</button>}</div>
 </>}
 {step===2&&<form onSubmit={e=>{e.preventDefault();go(3);}}>
  <h1 tabIndex={-1}>Who’s packing <em>with me?</em></h1>
  <div className="fields"><label>Display name<input required maxLength={90} autoComplete="name" value={name} onChange={e=>setName(e.target.value)} placeholder="Your name"/></label>
  <label>WhatsApp number<input required maxLength={28} type="tel" autoComplete="tel" value={phone} onChange={e=>setPhone(e.target.value)}/><small>{data.sendsCard&&'Your crew ID card comes to this number on WhatsApp. '}Use your country code for a number outside India.</small></label>
  <label>Crew designation<div className="field-inline"><input required maxLength={65} value={fullDesignation} onChange={e=>setDesignation(e.target.value)}/><button type="button" className="button outline icon-button" title="Shuffle designation" aria-label="Shuffle designation" onClick={()=>setDesignation(designations[(designations.indexOf(fullDesignation)+1)%designations.length])}><Shuffle size={19}/></button></div></label></div>
  <details><summary>Anything else Bhuvi should know?</summary><div className="fields"><label>Notes<textarea maxLength={400} value={notes} onChange={e=>setNotes(e.target.value)}/></label><label>Skills or special assistance<input maxLength={200} value={skills} onChange={e=>setSkills(e.target.value)}/></label><label>Additional availability<input maxLength={200} value={extra} onChange={e=>setExtra(e.target.value)}/></label></div></details>
  <label className="checkbox"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/> {data.sendsCard?'Also send me WhatsApp reminders and changes to my timings':'Send me WhatsApp updates about my bookings'}</label>
  <div className="flow-actions"><button type="submit" className="button red-button"><Ticket size={17}/> Preview crew pass</button><button type="button" className="plain-link" onClick={()=>go(1)}>Back</button></div>
 </form>}
 {step===3&&<>
  <h1 tabIndex={-1}>Your <em>crew pass.</em></h1>
  {!existing?<><p>Give your pass a portrait, or let Boxu stand in.</p><div className="pass-builder"><Preview name={name} designation={fullDesignation} photo={photo} mission={items[0]?itemLabel(items[0]):''}/><PhotoBooth photo={photo} setPhoto={setPhoto} share={share} setShare={setShare}/></div></>:<p>Your extra timings will be added to your existing crew pass.</p>}
  <div className="flow-actions"><button className="button red-button" disabled={busy||items.length===0} onClick={()=>submit()}><Check size={19}/> {busy?'Saving your place…':'I’m showing up'}</button><button className="plain-link" disabled={busy} onClick={()=>go(existing?1:2)}>Back</button></div>
 </>}
 {error&&step!==1&&<p className="error" role="alert">{error}</p>}
 {joined&&step===3&&<div className="already-joined" role="alert"><h2>You’re already on the crew.</h2>
  <p>{name.trim()} joined with this number before. To add another time, open the private link you saved, or ask Bhuvi for it.</p>
  <button className="button outline" disabled={busy} onClick={()=>submit(true)}>This is a different person, join anyway</button></div>}
 </div><aside className="flow-side">
 {step!==3&&<div className="boxu-note"><Boxu/><div><strong>A little time goes a long way.</strong><p>Pick whatever fits your day.</p></div></div>}
 <div className="summary-ticket"><p className="eyebrow"><Package size={15}/> Your crew timings</p>
 {items.length===0&&!current&&<p>Your timings will show up here.</p>}
 {items.map((t,i)=><div className="bag-item" key={t.mission+'-'+t.start}><div><strong>{itemLabel(t)}</strong><span>{slotLabel(t.start,t.end)}</span></div>{step===1&&<button className="plain-link" aria-label={'Remove '+itemLabel(t)} onClick={()=>setItems(items.filter((_,n)=>n!==i))}><X size={17}/></button>}</div>)}
 {step===1&&current&&!items.some(t=>t.mission===current.mission&&sameInstant(t.start,current.start)&&sameInstant(t.end,current.end))&&<div className="bag-item"><div><strong>{itemLabel(current)}</strong><span><Clock3 size={13}/> {slotLabel(current.start,current.end)}</span><span><MapPin size={13}/> {location?.name}</span></div></div>}
 </div>
 </aside></div>
 </main>;
}

function Preview({name,designation,photo,mission}:{name:string;designation:string;photo:Blob|null;mission:string}){
 const [url,setUrl]=useState('');
 useEffect(()=>{if(!photo)return;const url=URL.createObjectURL(photo);const timer=setTimeout(()=>setUrl(url),0);return()=>{clearTimeout(timer);URL.revokeObjectURL(url);};},[photo]);
 return <div className="preview" role="group" aria-label="Crew pass preview"><strong className="preview-title">The Village Crew</strong>
 <div className="preview-portrait">{photo&&url?
 // eslint-disable-next-line @next/next/no-img-element
 <img src={url} alt="Portrait on your crew pass"/>:<Boxu/>}</div><strong className="preview-name">{name||'Your name'}</strong><span>{designation}</span><small>{mission}</small></div>;
}
