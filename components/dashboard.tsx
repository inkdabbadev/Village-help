'use client';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import {Clipboard, Copy, MessageCircle, RefreshCw, Search, Trash2} from 'lucide-react';
import {dateKey,dayLabel,slotLabel,timeLabel,type Catalogue} from '@/lib/domain';
import {crewMembers,doubleEntries,type CrewMember,type HQData,type StaffBooking,type StaffLocation,timeInput,toIST} from '@/lib/hq';
import {CrewDirectory,CrewPhoto,DeleteCrew,DoubleEntries} from './crew-records';
import {Boxu} from './brand';
import {Scanner} from './scanner';

export function SignIn(){
 const [error,setError]=useState(''),[busy,setBusy]=useState(false);
 return <main className="wrap flow hq-login"><Boxu/><h1>Moving HQ<span className="red">.</span></h1>
 <p>Sign in with your assigned staff account.</p>
 <form className="fields" onSubmit={async event=>{
  event.preventDefault();setBusy(true);setError('');
  const form=new FormData(event.currentTarget);
  try{const response=await fetch('/api/hq/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(Object.fromEntries(form))});const result=await response.json();if(!response.ok)throw new Error(result.error);window.location.reload();}
  catch(error){setError((error as Error).message);}finally{setBusy(false);}
 }}><label>Email<input name="email" type="email" autoComplete="username" required/></label><label>Password<input name="password" type="password" autoComplete="current-password" required/></label>
 <button className="button red-button" disabled={busy}>{busy?'Signing in…':'Sign in'}</button>{error&&<p className="error" role="alert">{error}</p>}
 </form></main>;
}
const active=(b:StaffBooking)=>!['cancelled','no_show'].includes(b.status);
const duration=(start:string|null,end:string|null)=>start&&end?(Date.parse(end)-Date.parse(start))/3600000:0;
const clock=(value:string|null)=>value?timeLabel(value):'—';
const labels:Record<string,string>={check_in:'Check in',check_out:'Check out',complete:'Mark completed',no_show:'Report no-show',cancel:'Cancel booking'};
const messageLabels:Record<string,string>={booking:'Booking confirmation',reminder:'Upcoming booking reminder',instructions:'Location instructions',rescheduled:'Reschedule notice',cancelled:'Cancellation notice',thanks:'Thank-you message'};
const tabs=['Overview','Master calendar','Crew directory','Attendance desk','Capacity','Integrations','Daily briefing'];

export function Dashboard({initial,catalogue,health,notifications}:{initial:HQData;catalogue:Catalogue;health?:Record<string,string>;notifications:string[]}){
 const [data,setData]=useState(initial),[cal,setCal]=useState(catalogue),[tab,setTab]=useState(initial.admin?'Overview':'Attendance desk');
 const [day,setDay]=useState(catalogue.days.includes(dateKey(new Date().toISOString()))?dateKey(new Date().toISOString()):catalogue.days[0]||'');
 const [view,setView]=useState('day'),[loc,setLoc]=useState(''),[mission,setMission]=useState(''),[status,setStatus]=useState('');
 const [lookup,setLookup]=useState(''),[foundIds,setFoundIds]=useState<string[]|null>(null),[selected,setSelected]=useState<string|null>(null),[draft,setDraft]=useState(false);
 const [desk,setDesk]=useState(initial.locations.length===1?initial.locations[0].id:'');
 const [notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const [crewSearch,setCrewSearch]=useState('');
 const [leaving,setLeaving]=useState<CrewMember|null>(null),[leaveError,setLeaveError]=useState('');
 const [checkedHealth,setCheckedHealth]=useState<Record<string,string>|null>(null);
 const [now,setNow]=useState(()=>Date.now());
 useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),30000);return()=>clearInterval(timer);},[]);
 useEffect(()=>{if(selected)document.querySelector('.staff-detail')?.scrollIntoView({block:'start'});},[selected]);
 const booking=data.bookings.find(b=>b.id===selected);
 const staffTabs=data.admin?tabs:['Master calendar','Attendance desk'];
 const displayedMissions=data.missions.filter(m=>!loc||m.location_id===loc);
 const upcoming=data.bookings.filter(b=>active(b)&&b.start&&Date.parse(b.start)>now);
 const nextDays=cal.days.filter(d=>d>=day).slice(0,3);
 const filtered=data.bookings.filter(b=>(!loc||b.locationId===loc)&&(!mission||b.missionId===mission)&&(!status||b.status===status)&&(!b.start||(view==='day'?dateKey(b.start)===day:view==='three'?nextDays.includes(dateKey(b.start)):true)));
 const people=crewMembers(data.bookings),doubles=data.admin?doubleEntries(people):[];
 const crew=people.filter(m=>(m.name+' '+m.crew+' '+m.designation+' '+(m.phone||'')).toLowerCase().includes(crewSearch.trim().toLowerCase()));
 const visibleLocations=data.locations.filter(l=>!loc||l.id===loc);
 const deskBookings=data.bookings.filter(b=>!desk||b.locationId===desk);
 async function reload(){
  const [hq,availability]=await Promise.all([fetch('/api/hq',{cache:'no-store'}),fetch('/api/catalogue',{cache:'no-store'})]);
  if(hq.ok)setData(await hq.json());else if(hq.status===401)window.location.reload();
  if(availability.ok)setCal(await availability.json());
 }
 async function action(payload:Record<string,unknown>,confirmation?:string){
  if(confirmation&&!window.confirm(confirmation))return;
  setBusy(true);setNotice('');
  try{
   const response=await fetch('/api/hq',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
   const result=await response.json();if(!response.ok)throw new Error(result.error);
   await reload();setNotice('Saved.');
  }catch(error){setNotice((error as Error).message||'We couldn’t save that change.');}
  finally{setBusy(false);}
 }
 async function erase(member:CrewMember){
  setBusy(true);setLeaveError('');setNotice('');
  try{
   const response=await fetch('/api/hq',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'erase',crew:member.id})});
   const result=await response.json();if(!response.ok)throw new Error(result.error);
   setSelected(null);setLeaving(null);await reload();
   setNotice(member.name+' ('+result.number+') was deleted.'+(result.files?'':' Their stored photo couldn’t be reached just now, so it’s queued for removal.'));
   window.scrollTo({top:0,behavior:'smooth'});
  }catch(error){setLeaveError((error as Error).message||'We couldn’t delete this person. Nothing was changed.');}
  finally{setBusy(false);}
 }
 const open=(id:string)=>{setSelected(id);setDraft(false);};
 const remove=(member:CrewMember)=>{setLeaveError('');setLeaving(member);};
 async function find(value:string,scan=false){
  setBusy(true);setNotice('');setSelected(null);setFoundIds([]);
  try{
   const response=await fetch('/api/hq?'+new URLSearchParams({[scan?'scan':'crew']:value,...(desk?{desk}:{})}),{cache:'no-store'});
   const next=await response.json() as HQData&{error?:string};
   if(!response.ok)throw new Error(next.error);
   setFoundIds(next.bookings.map(b=>b.id));
   setData(old=>({...old,bookings:[...new Map([...old.bookings,...next.bookings].map(b=>[b.id,b])).values()]}));
   if(next.bookings.length===1)setSelected(next.bookings[0].id);
   if(!next.bookings.length)setNotice('No bookings found for that crew number at your location.');
  }catch(error){setNotice((error as Error).message||'Could not look up the pass.');}
  finally{setBusy(false);}
 }
 const brief=['MOVING HQ — '+(day?dayLabel(day,true):'Daily briefing'),...data.locations.flatMap(l=>{
  const assigned=data.bookings.filter(b=>b.locationId===l.id&&active(b)&&(b.start?dateKey(b.start)===day:l.remote));
  const missions=data.missions.filter(m=>m.location_id===l.id);
  const available=new Set(missions.flatMap(m=>(cal.slots[m.id]||[]).filter(s=>dateKey(s.start)===day&&s.remaining&&['available','limited','urgent'].includes(s.state)).map(s=>timeLabel(s.start))));
  const urgent=missions.filter(m=>m.urgent&&!m.completed).map(m=>m.name);
  const arrivals=assigned.filter(b=>b.start&&Date.parse(b.start)>now);
  return ['',l.name.toUpperCase()+(l.captain?' — '+l.captain:''),...(l.captain_phone?['Captain: '+l.captain_phone]:[]),
   ...(assigned.length?assigned.map(b=>clock(b.start)+' · '+b.name+' · '+b.mission):['No booked crew']),
   ...(arrivals.length?['Upcoming arrivals: '+arrivals.length]:[]),...(available.size?['Open starts: '+[...available].join(', ')]:[]),...(urgent.length?['Urgent: '+urgent.join(', ')]:[])];
 })].join('\n');
 const days=view==='three'?nextDays:[day];
 const capacityHours=data.locations.reduce((total,l)=>{const available=new Map<string,number>();
  for(const m of data.missions.filter(m=>m.location_id===l.id&&!m.completed))for(const s of cal.slots[m.id]||[]){
   if(s.remaining>0&&['available','limited','urgent'].includes(s.state))available.set(s.start,Math.max(available.get(s.start)||0,s.remaining));
  }
  return total+available.size/2;
 },0);
 return <main className="wrap flow hq">
  <div className="pass-header"><div>{(cal.demo||!data.admin)&&<p className="eyebrow">{cal.demo?'Local preview':'Location captain'}</p>}<h1>Moving HQ<span className="red">.</span></h1></div>
  <div className="hq-actions"><button className="plain-link" onClick={()=>{void reload();}}><RefreshCw size={16}/> Refresh</button>{!cal.demo&&<button className="plain-link" onClick={async()=>{await fetch('/api/hq/login',{method:'POST',headers:{'Content-Type':'application/json'},body:'{"logout":true}'});window.location.reload();}}>Sign out</button>}</div></div>
  <nav className="location-tabs hq-tabs" aria-label="Moving HQ sections">{staffTabs.map(label=><button key={label} aria-pressed={label===tab} onClick={()=>{setTab(label);setSelected(null);setNotice('');setDraft(false);}}>{label}{label==='Crew directory'&&doubles.length>0&&<span className="tab-count">{doubles.length}<span className="sr-only"> possible double entries</span></span>}</button>)}{data.admin&&<><Link className="button outline" href="/hq/guestbook">Guestbook</Link><Link className="button outline" href="/hq/aftermove">Aftermove</Link></>}</nav>
  {notice&&<p className="callout" role="status">{notice}</p>}
  {tab==='Overview'&&<><div className="metrics">{[
  ['Friends registered',people.filter(m=>m.active).length],['Upcoming arrivals',upcoming.length],['On site now',data.bookings.filter(b=>b.status==='checked_in').length],
  ['Confirmed hours',data.bookings.filter(active).reduce((n,b)=>n+duration(b.start,b.end),0)],['Open location-hours',capacityHours],
  ['Missions needing help',data.missions.filter(m=>m.urgent&&!m.completed).length],['Completed missions',data.missions.filter(m=>m.completed).length]
  ].map(([label,total])=><div key={label}><strong>{total}</strong><span>{label}</span></div>)}</div>
  {doubles.length>0&&<button className="doubles-alert" onClick={()=>{setTab('Crew directory');setCrewSearch('');}}><Copy size={24}/><span><strong>{doubles.length===1?'Someone may have joined twice':doubles.length+' people may have joined twice'}</strong><span>{doubles.slice(0,3).map(d=>d.members[0].name).join(', ')}{doubles.length>3?' and others':''}</span></span><span>Review</span></button>}
  <h2>Upcoming arrivals</h2><BookingList rows={upcoming.slice(0,8)} pick={id=>{setSelected(id);setDraft(false);}}/></>}
  {tab==='Master calendar'&&<>
  <div className="staff-filters">
  <label className="staff-field">View<select value={view} onChange={e=>setView(e.target.value)}><option value="day">Day</option><option value="three">Three days</option><option value="agenda">Full agenda</option></select></label>
  <label className="staff-field">Date<input type="date" value={day} onChange={e=>setDay(e.target.value)}/></label>
  <label className="staff-field">Location<select value={loc} onChange={e=>{setLoc(e.target.value);setMission('');}}><option value="">All locations</option>{data.locations.map(l=><option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
  <label className="staff-field">Mission<select value={mission} onChange={e=>setMission(e.target.value)}><option value="">All missions</option>{displayedMissions.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
  <label className="staff-field">Status<select value={status} onChange={e=>setStatus(e.target.value)}><option value="">All statuses</option>{['confirmed','checked_in','checked_out','completed','no_show','cancelled'].map(s=><option key={s}>{s}</option>)}</select></label>
  </div>
  {view!=='agenda'&&<div className="resource-days">{days.filter(Boolean).map(d=>{
   const rows=filtered.filter(b=>b.start&&dateKey(b.start)===d);
   const times=[...new Set(rows.flatMap(b=>b.start?[b.start]:[]))].sort((a,b)=>Date.parse(a)-Date.parse(b));
   return <section key={d}><h3>{dayLabel(d,true)}</h3><div className="resources" style={{'--columns':visibleLocations.length} as React.CSSProperties}>
    <div className="resource-head">Time</div>{visibleLocations.map(l=><div className="resource-head" key={l.id}>{l.name}</div>)}
    {times.map(time=><div className="resource-row" key={time}><div>{clock(time)}</div>{visibleLocations.map(l=><div key={l.id}>{rows.filter(b=>b.locationId===l.id&&b.start===time).map(b=><button key={b.id} className="resource-booking" style={{'--accent':b.color} as React.CSSProperties} onClick={()=>{setSelected(b.id);setDraft(false);}}><strong>{b.name}</strong><small>{b.mission}</small><small>{clock(b.start)}–{clock(b.end)}</small></button>)}</div>)}</div>)}</div>{!times.length&&<p className="fine">No scheduled arrivals match these filters.</p>}</section>;
  })}</div>}
  <div className={view==='agenda'?'agenda':'agenda mobile-agenda'}>{visibleLocations.map(l=><section key={l.id}><h3>{l.name}</h3><BookingList rows={filtered.filter(b=>b.locationId===l.id)} pick={id=>{setSelected(id);setDraft(false);}}/></section>)}</div>
  {view!=='agenda'&&filtered.some(b=>!b.start)&&<div className="desktop-flex"><h3>Flexible remote bookings</h3><BookingList rows={filtered.filter(b=>!b.start)} pick={setSelected}/></div>}
  </>}
  {tab==='Crew directory'&&<><label className="staff-field lookup-label">Search crew<input type="search" placeholder="Name, phone or crew number" value={crewSearch} onChange={e=>setCrewSearch(e.target.value)}/></label>
  {data.admin&&!crewSearch&&<DoubleEntries groups={doubles} pick={open} remove={remove}/>}
  <h2>{crewSearch?'Matches':'Everyone'}</h2><CrewDirectory people={crew} pick={open} remove={remove}/></>}
  {tab==='Attendance desk'&&<div className="flow-grid"><div><label className="staff-field lookup-label">Location desk<select value={desk} onChange={e=>{setDesk(e.target.value);setSelected(null);setFoundIds(null);}}>
   <option value="">All assigned locations</option>{data.locations.map(l=><option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
   <Scanner onRead={v=>{void find(v,true);}}/><form className="ticket-links" onSubmit={e=>{e.preventDefault();void find(lookup);}}>
   <input aria-label="Crew number" value={lookup} onChange={e=>setLookup(e.target.value)} placeholder="VLG-0001" required/><button className="button outline" disabled={busy}><Search size={16}/> Look up</button></form>
   {foundIds&&<BookingList rows={data.bookings.filter(b=>foundIds.includes(b.id))} pick={id=>{setSelected(id);setDraft(false);}}/>}
   <h2>On site now</h2><BookingList rows={deskBookings.filter(b=>b.status==='checked_in')} pick={setSelected}/>
   <h2>Late arrivals</h2><BookingList rows={deskBookings.filter(b=>b.status==='confirmed'&&b.start&&b.end&&Date.parse(b.start)<now&&Date.parse(b.end)>now)} pick={setSelected}/>
  </div><div><h2>Attendance history</h2><BookingList rows={deskBookings.filter(b=>b.in||b.status==='no_show').slice().reverse()} pick={setSelected}/></div></div>}
  {tab==='Capacity'&&<div className="flow-grid"><div><h2>Location limits</h2>{data.locations.map(l=><form className="capacity-row" key={l.id+'-'+l.capacity} onSubmit={e=>{e.preventDefault();void action({action:'capacity',location:l.id,capacity:Number(new FormData(e.currentTarget).get('capacity'))});}}>
  <label className="staff-field">{l.name}<input name="capacity" type="number" min="1" max="1000" defaultValue={l.capacity} required/></label><button className="button outline" disabled={busy}>Save capacity</button></form>)}
  <h2>Operating hours</h2><p>Open or close a time range in 30-minute increments. Times are in IST.</p><form className="fields" onSubmit={e=>{e.preventDefault();const form=new FormData(e.currentTarget);const end=toIST(form.get('end'));void action({action:end?'hours':'block',location:form.get('location'),start:toIST(form.get('start')),end:end||undefined,capacity:form.get('capacity')?Number(form.get('capacity')):null,open:form.get('open')==='yes'});}}>
  <label>Location<select name="location">{data.locations.map(l=><option key={l.id} value={l.id}>{l.name}</option>)}</select></label><label>Starts at<input name="start" type="datetime-local" step={1800} required/></label>
  <label>Ends at<input name="end" type="datetime-local" step={1800}/><small>Leave blank to edit a single half-hour block.</small></label>
  <label>Capacity override<input name="capacity" type="number" min={1} max={1000}/></label><label>Availability<select name="open"><option value="yes">Open</option><option value="no">Closed</option></select></label><button className="button red-button" disabled={busy}>Save operating hours</button></form>
  {data.locations.map(l=><LocationEditor key={l.id} location={l} busy={busy} submit={action}/>)}
  </div><div><h2>Mission limits</h2>{data.missions.map(m=><form key={m.id+'-'+m.capacity+'-'+m.completed+'-'+m.urgent} className="summary-ticket" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void action({action:'mission',mission:m.id,capacity:Number(f.get('capacity')),urgent:f.has('urgent'),completed:f.has('completed')});}}>
  <label className="staff-field">{m.name}<input name="capacity" type="number" min="1" max="1000" defaultValue={m.capacity} required/></label>
  <label className="checkbox"><input type="checkbox" name="urgent" defaultChecked={m.urgent}/> Urgent</label><label className="checkbox"><input type="checkbox" name="completed" defaultChecked={m.completed}/> Completed</label>
  <button className="button outline" disabled={busy}>Save mission</button></form>)}</div></div>}
  {tab==='Integrations'&&<>{!cal.demo&&<button className="button outline" disabled={busy} onClick={async()=>{
   setBusy(true);setNotice('');
   try{const response=await fetch('/api/hq/health',{cache:'no-store'});const result=await response.json();if(!response.ok)throw new Error(result.error);setCheckedHealth(result);}
   catch(error){setNotice((error as Error).message);}
   finally{setBusy(false);}
  }}><RefreshCw size={16}/> Check connections</button>}<div className="crew-grid">{Object.entries(checkedHealth||health||{}).map(([provider,state])=><div key={provider} className="summary-ticket"><h3>{provider.startsWith('calendar:')?(data.locations.find(l=>l.id===provider.slice(9))?.name||'Location')+' calendar':provider}</h3><p>{state}</p></div>)}</div>
  {!cal.demo&&<button className="button outline" disabled={busy} onClick={async()=>{
   setBusy(true);setNotice('');
   try{
    const reply=await fetch('/api/hq/sheets',{method:'POST'});
    const result=await reply.json();
    if(!reply.ok)throw new Error(result.error||'Could not sync Google Sheets.');
    setNotice(result.synced?'Google Sheets is up to date.':'Google Sheets sync is already in progress.');
    await reload();
   }catch(error){setNotice((error as Error).message);}
   finally{setBusy(false);}
  }}><RefreshCw size={16}/> Sync Google Sheets now</button>}
  <h2>Sync queue</h2><button className="button outline" disabled={busy} onClick={()=>action({action:'retry'})}><RefreshCw size={16}/> Retry failed syncs</button>
  <div className="job-list">{data.jobs.length?data.jobs.map((job,i)=><div key={job.kind+i}><strong>{job.kind}</strong><span>{job.state} · {job.attempts} attempts</span>{job.error&&<p>{job.error}</p>}</div>):<p>No pending synchronisations.</p>}</div></>}
  {tab==='Daily briefing'&&<><label className="staff-field lookup-label">Briefing date<input type="date" value={day} onChange={e=>setDay(e.target.value)}/></label><textarea rows={17} className="brief" value={brief} readOnly aria-label="Daily briefing"/>
   <div className="ticket-links"><button className="button outline" onClick={async()=>{try{await navigator.clipboard.writeText(brief);setNotice('Briefing copied.');}catch{setNotice('Select and copy the message from the field.');}}}><Clipboard size={16}/> Copy briefing</button><a className="button outline" href={'https://wa.me/?text='+encodeURIComponent(brief)} target="_blank" rel="noreferrer"><MessageCircle size={16}/> Open WhatsApp</a></div></>}
  {booking&&<div className="staff-detail" role="region" aria-label="Booking detail">
   <div className="ticket-heading"><div><p className="eyebrow">{booking.crew} · BK-{String(booking.number).padStart(4,'0')}</p><h2>{booking.name}</h2></div><button className="plain-link" onClick={()=>setSelected(null)}>Close details</button></div>
   <CrewPhoto b={booking}/><p><strong>{booking.mission} · {booking.location}</strong></p><p>{slotLabel(booking.start,booking.end)} · {booking.status.replaceAll('_',' ')}</p>
   {booking.notes&&<p><strong>Volunteer notes</strong> {booking.notes}</p>}
   {booking.skills&&<p><strong>Skills or special assistance</strong> {booking.skills}</p>}
   {booking.extra&&<p><strong>Additional availability</strong> {booking.extra}</p>}
   {booking.in&&<p>Actual attendance {clock(booking.in)}–{clock(booking.out)}{booking.out?' · '+duration(booking.in,booking.out).toFixed(2)+' hours':''}</p>}
   {booking.captain&&<p className="fine">Updated by staff {booking.captain}</p>}
   <div className="ticket-links">{(
    booking.status==='confirmed'?['check_in','no_show',...(data.admin?['cancel']:[])]:
    booking.status==='checked_in'?['check_out','complete']:booking.status==='checked_out'?['complete']:[]
   ).map(t=><button key={t} className="button outline" disabled={busy} onClick={()=>action({action:t,booking:booking.id},labels[t]+' for '+booking.name+'?')}>{labels[t]}</button>)}
   {booking.status!=='cancelled'&&<button className="button outline" onClick={()=>setDraft(!draft)}>{draft?'Close editor':'Edit attendance or booking'}</button>}</div>
   {data.admin&&<div className="ticket-links">
    <a className="plain-link" href={'/api/card?variant=pass&crew='+booking.crewId}>Download crew pass</a>
    <a className="plain-link" href={'/api/card?variant=pass&refresh=1&crew='+booking.crewId}>Regenerate and download</a>
    {booking.photo&&<button className="plain-link" disabled={busy} onClick={()=>action({action:'photo',crew:booking.crewId},'Remove this photo from the private register and crew cards?')}>Remove photo</button>}
    {booking.active&&<button className="plain-link" disabled={busy} onClick={()=>action({action:'deactivate',crew:booking.crewId},'Deactivate this profile and cancel its active bookings?')}>Deactivate profile</button>}
    <button className="button danger" disabled={busy} onClick={()=>remove(people.find(m=>m.id===booking.crewId)!)}><Trash2 size={18}/> Delete crew member</button>
   </div>}
   {data.admin&&notifications.length>0&&<form className="capacity-row" onSubmit={e=>{
    e.preventDefault();
    const notification=String(new FormData(e.currentTarget).get('notification'));
    const reviewed=booking.messages[notification]==='uncertain';
    void action({action:'notify',booking:booking.id,notification,reviewed},reviewed?'Queue another notification only if you checked the previous delivery with your WhatsApp provider. Continue?':'Queue this WhatsApp notification for '+booking.name+'?');
   }}>
   <label className="staff-field">WhatsApp notification<select name="notification">{notifications.map(n=><option key={n} value={n}>{messageLabels[n]}{booking.messages[n]?' · '+booking.messages[n].replaceAll('_',' '):''}</option>)}</select></label>
   <button className="button outline" disabled={busy}>Queue message</button></form>}
   {tab==='Crew directory'&&<BookingList rows={data.bookings.filter(b=>b.crewId===booking.crewId)} pick={id=>{setSelected(id);setDraft(false);}}/>}
   {draft&&<div className="crew-grid"><TimeEditor key={booking.id+'-attend'} booking={booking} busy={busy} onSubmit={action}/>
    {data.admin&&booking.status==='confirmed'&&<TimeEditor key={booking.id+'-reserve'} booking={booking} missions={data.missions} busy={busy} onSubmit={action}/>}</div>}
  </div>}
  {leaving&&<DeleteCrew key={leaving.id} member={leaving} busy={busy} error={leaveError} close={()=>setLeaving(null)} confirm={()=>void erase(leaving)}/>}
 </main>;
}

function LocationEditor({location:l,busy,submit}:{location:StaffLocation;busy:boolean;submit:(payload:Record<string,unknown>)=>void}){
 return <details className="summary-ticket"><summary>{l.name} details</summary>
 <form className="fields" onSubmit={e=>{e.preventDefault();const form=new FormData(e.currentTarget);void submit({...Object.fromEntries(form),action:'location',location:l.id,active:form.has('active')});}}>
 <label>Display name<input name="name" defaultValue={l.name} maxLength={75} required/></label>
 <label>Public locality<input name="locality" defaultValue={l.locality} maxLength={150}/></label>
 <label>Private address<input name="address" defaultValue={l.address||''} maxLength={400}/></label>
 <label>Google Maps URL<input name="maps" defaultValue={l.maps||''} type="url" maxLength={400}/></label>
 <label>Captain name<input name="captain" defaultValue={l.captain||''} maxLength={90}/></label>
 <label>Captain contact<input name="captainPhone" defaultValue={l.captain_phone||''} type="tel" maxLength={30}/></label>
 <label>Arrival instructions<textarea name="instructions" defaultValue={l.instructions||''} maxLength={500}/></label>
 <label>WhatsApp group invite<input name="group" defaultValue={l.group_url||''} type="url" maxLength={400}/></label>
 <div className="fields two"><label>Location colour<input name="color" type="color" defaultValue={l.color}/></label>
 <label>Location icon<select name="icon" defaultValue={l.icon}>{['home','studio','plant','heart','box','zap'].map(i=><option key={i}>{i}</option>)}</select></label></div>
 <label className="checkbox"><input name="active" type="checkbox" defaultChecked={l.active}/> Open to new bookings</label>
 <button className="button outline" disabled={busy}>Save location</button>
 </form></details>;
}

function BookingList({rows,pick}:{rows:StaffBooking[];pick:(id:string)=>void}){
 return rows.length?<ul className="staff-list">{rows.map(b=><li key={b.id}><button className="staff-booking" style={{'--accent':b.color} as React.CSSProperties} onClick={()=>pick(b.id)}><strong>{b.name} · {b.mission}</strong><span>{slotLabel(b.start,b.end)} · {b.status.replaceAll('_',' ')}</span></button></li>)}</ul>:<p className="fine">No bookings to show.</p>;
}
function TimeEditor({booking,missions,busy,onSubmit}:{booking:StaffBooking;missions?:HQData['missions'];busy:boolean;onSubmit:(payload:Record<string,unknown>,confirmation?:string)=>void}){
 return <form className="fields summary-ticket" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void onSubmit({action:missions?'reschedule':'correct',booking:booking.id,mission:missions?f.get('mission'):undefined,start:toIST(f.get('start')),end:toIST(f.get('end'))},missions?'Save the new booking time and mission?':'Save these attendance corrections?');}}>
 <strong>{missions?'Reschedule or reassign':'Correct attendance'} · IST</strong>
 {missions&&<label>Mission<select name="mission" defaultValue={booking.missionId}>{missions.filter(m=>!m.completed).map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>}
 <label>{missions?'Start':'Check-in'}<input name="start" type="datetime-local" defaultValue={timeInput(missions?booking.start:booking.in)} step={missions?1800:60}/></label>
 <label>{missions?'End':'Checkout'}<input name="end" type="datetime-local" defaultValue={timeInput(missions?booking.end:booking.out)} step={missions?1800:60}/></label>
 <button className="button red-button" disabled={busy}>Save changes</button>
 </form>;
}
