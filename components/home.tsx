'use client';

import {useEffect,useRef,useState} from 'react';
import Image from 'next/image';
import {Check, Heart, House, Mail, Package, Radio, Sparkles, Sprout, Ticket, Zap} from 'lucide-react';
import {dayLabel,type Catalogue,type Location} from '@/lib/domain';
import type {VillageStory} from '@/lib/village-story';
import {Flow} from './registration';

const icons={box:Package,zap:Zap,plant:Sprout,heart:Heart,studio:Radio,home:House};

export function Home({initial,initialStory}:{initial:Catalogue|null;initialStory:VillageStory|null}){
 const [catalogue,setCatalogue]=useState(initial);
 const [story,setStory]=useState(initialStory);
 const [location,setLocation]=useState('');
 const [expanded,setExpanded]=useState(false);
 const [selected,setSelected]=useState('');
 const [inFlow,setInFlow]=useState(false);
 const [checking,setChecking]=useState(false);
 const heading=useRef<HTMLHeadingElement>(null);
 const missions=catalogue?.missions||[],locations=catalogue?.locations||[];
 const filtered=location?missions.filter(m=>m.location_id===location):missions;
 const shown=location||expanded?filtered:filtered.slice(0,4);
 const selectedMission=missions.find(m=>m.id===selected);
 const selectedDestination=locations.find(l=>l.id===selectedMission?.location_id);
 const dateLabel=catalogue?.days.length?campaignDate(catalogue.days):null;

 useEffect(()=>{
  if(inFlow)return;
  const controller=new AbortController();
  const refresh=async()=>{
   if(document.visibilityState!=='visible')return;
   try{
    const response=await fetch('/api/story',{cache:'no-store',signal:controller.signal});
    if(response.ok)setStory(await response.json());
   }catch{/* Keep the last successfully fetched progress. */}
  };
  const timer=setInterval(()=>{void refresh();},30000);
  document.addEventListener('visibilitychange',refresh);
  return()=>{controller.abort();clearInterval(timer);document.removeEventListener('visibilitychange',refresh);};
 },[inFlow]);

 function pickLocation(site:Location){
  setLocation(site.id);
  if(selectedMission?.location_id!==site.id)setSelected('');
  requestAnimationFrame(()=>heading.current?.focus());
 }
 async function retry(){
  setChecking(true);
  try{const response=await fetch('/api/catalogue',{cache:'no-store'});if(response.ok)setCatalogue(await response.json());}
  catch{/* Leave a working retry control available. */}
  finally{setChecking(false);}
 }
 if(inFlow&&catalogue)return <Flow initial={catalogue} initialMission={selected} onExit={()=>{
  setInFlow(false);
  requestAnimationFrame(()=>heading.current?.focus());
 }}/>;

 return <main className="village-home" id="top">
  <section className="invitation spread" id="invitation" aria-labelledby="invitation-title">
   <div className="invitation-copy">
    <p className="ink-label edition">The Great Bhuvi Move <span aria-hidden="true">✦</span> 2026</p>
    <h1 id="invitation-title">It takes a village to <em>move a Bhuvi<span>.</span></em></h1>
    <p className="invitation-intro">I’m packing up one home and starting another. Could you come help me move?</p>
    <div className="invitation-actions">
     <a className="button red-button" href="#missions"><Ticket size={19}/> Count me in</a>
     <a className="plain-link" href="#letter"><Mail size={17}/> Read my letter</a>
    </div>
   </div>
   <figure className="moving-print">
    <div className="moving-art" aria-hidden="true"/>
    <Image priority src="/moving-day.webp" width={1280} height={960} sizes="(max-width: 760px) 94vw, (max-width: 1150px) 50vw, 650px" alt="Three friends carrying boxes, a lamp, and a tall plant beside a little moving truck."/>
    <figcaption><span className="script">Many hands, one new home.</span>{dateLabel&&<span className="ink-label">{dateLabel}</span>}</figcaption>
   </figure>
  </section>
  <section className="letter-band" id="letter" aria-labelledby="letter-title">
   <div className="spread letter">
    <div className="letter-margin"><span className="letter-seal" aria-hidden="true"><Heart size={28}/></span><span className="script">A note from Bhuvi</span></div>
    <div className="letter-body">
     <h2 id="letter-title">So, I’m asking.</h2>
     <p>Karthik told me something very simple the other day that stayed with me.</p>
     <blockquote>“Machi, you just have to ask.”</blockquote>
     <p>Just because I’ve done things for people without them having to ask doesn’t mean I should expect the same. People aren’t always going to know when I need help. I need to tell them.</p>
     <p>Somewhere along the way, I had forgotten that asking for help was even an option. That I didn’t have to figure everything out by myself.</p>
     <p>So, this is me learning to ask. And this little website is my rather elaborate, very Bhuvi way of doing it.</p>
     <p>If you’ve got an hour to pack, declutter, or keep me company while I decide whether I need seventeen cables, I’d love to see you.</p>
     <p className="script signature">Love, Bhuvi</p>
    </div>
   </div>
  </section>

  <section className="spread casting" id="missions" aria-labelledby="crew-title">
   <div className="editorial-heading"><div><p className="ink-label">The crew</p><h2 id="crew-title" tabIndex={-1} ref={heading}>What’s your<br/> <em>superpower?</em></h2></div><p>Pick the version of yourself you’d like to bring. All the superpowers here come with packing tape.</p></div>
   {!catalogue&&<div className="callout">The crew board couldn’t load. <button className="plain-link" disabled={checking} onClick={retry}>{checking?'Checking…':'Try again'}</button></div>}
   {location&&<div className="crew-filter"><span>Showing <strong>{locations.find(l=>l.id===location)?.name}</strong></span><button className="plain-link" onClick={()=>setLocation('')}>Show the whole crew</button></div>}
   {catalogue&&shown.length===0&&<p>There are no open roles here right now.</p>}
   <div className="crew-tickets" aria-label="Crew identities">
    {shown.map(m=>{
     const site=locations.find(l=>l.id===m.location_id),Icon=icons[m.icon as keyof typeof icons]||Package;
     const picked=selected===m.id;
     return <button className="identity-ticket" type="button" aria-pressed={picked} key={m.id} onClick={()=>setSelected(picked?'':m.id)}>
      <span className="ticket-stub" aria-hidden="true">{picked?<Check size={29}/>:<Icon size={29} strokeWidth={1.65}/>}</span>
      <span className="identity-copy"><strong>{m.designation}</strong><span>{m.description}</span><span className="identity-meta">{site?.name}{m.urgent?' · Help needed':''}</span></span>
     </button>;
    })}
   </div>
   <div className="casting-actions">
    {!location&&missions.length>4&&<button className="plain-link" onClick={()=>{setExpanded(!expanded);if(expanded&&selectedMission&&!missions.slice(0,4).includes(selectedMission))setSelected('');}}>{expanded?'Show fewer identities':'Meet the rest of the crew'}</button>}
    {selectedMission&&<a href="#destinations" className="button red-button"><Ticket size={18}/> Find my crew timings</a>}
   </div>
  </section>

  <section className="destination-band" id="destinations" aria-labelledby="destinations-title">
   <div className="spread">
    <div className="editorial-heading"><div><p className="ink-label">The route</p><h2 id="destinations-title">Where shall<br/> <em>we meet?</em></h2></div><p>I’ll share the exact address on your private crew pass.</p></div>
    <div className="destination-grid">
     {locations.filter(site=>!site.remote).map((site,i)=><Destination key={site.id} site={site} index={i} selected={selectedDestination?.id===site.id}
      choose={()=>{if(selectedMission?.location_id===site.id){setInFlow(true);window.scrollTo({top:0,behavior:'instant'});}else pickLocation(site);}}/>)}
    </div>
    {locations.filter(site=>site.remote).map(site=><p className="remote-route" key={site.id}><Radio size={19}/> Helping from afar? <button className="plain-link" onClick={()=>{
     if(selectedMission?.location_id===site.id){setInFlow(true);window.scrollTo({top:0,behavior:'instant'});}else pickLocation(site);
    }}>{selectedDestination?.id===site.id?'Choose my remote timings':`See ${site.name.toLowerCase()} roles`}</button></p>)}
   </div>
  </section>

  <section className="spread progress-spread" aria-labelledby="progress-title">
   <div><p className="ink-label">Moving day</p><h2 id="progress-title">Little by little<span>.</span></h2><p>Here’s how much of the move we’ve finished together.</p></div>
   {story&&story.progress.total>0?<div className="moving-progress">
    <div className="moving-count"><strong>{story.progress.completed}<span> / {story.progress.total}</span></strong><span>tasks done</span></div>
    <progress aria-label="Moving tasks completed" max={story.progress.total} value={story.progress.completed}/>
    <p>{story.progress.completed===story.progress.total?'All packed. Tea, anyone?':'This updates when the crew marks a task done.'}</p>
   </div>:<p>{story?'The tasks haven’t been posted yet.':'Moving progress is unavailable right now.'}</p>}
  </section>

  <section className="wall-band" aria-labelledby="wall-title"><div className="spread">
   <div className="editorial-heading"><div><p className="ink-label">The guestbook</p><h2 id="wall-title">Notes from<br/> <em>the village.</em></h2></div><p>After you get your crew pass, you can leave me a note or put it up here for everyone.</p></div>
   {story?.wall.length?<div className="wall-notes">{story.wall.map(note=><figure className="wall-note" key={note.key}><Heart size={20} aria-hidden="true"/><blockquote>{note.message}</blockquote><figcaption>{note.signature||'Someone from the village'}</figcaption></figure>)}</div>:
    <p className="wall-empty"><Sparkles size={20} aria-hidden="true"/>{story?'Room for the first note.':'The wall couldn’t load right now.'}</p>}
  </div></section>
 </main>;
}

function Destination({site,index,selected,choose}:{site:Location;index:number;selected:boolean;choose:()=>void}){
 const Icon=icons[site.icon as keyof typeof icons]||House;
 return <div className="destination" style={{'--station':site.color} as React.CSSProperties}>
  <div className="destination-print" aria-hidden="true"><span>{String(index+1).padStart(2,'0')}</span><Icon strokeWidth={1.15} size={78}/><Sparkles size={22}/></div>
  <h3>{site.name}</h3><p>{site.locality}</p>
  <button className={selected?'button red-button':'button outline'} type="button" onClick={choose}>{selected?'Choose my timings':'See roles here'}</button>
 </div>;
}

function campaignDate(days:string[]){
 const first=days[0],last=days.at(-1)!;
 if(first===last)return dayLabel(first,true);
 if(first.slice(0,7)===last.slice(0,7)){
  const date=new Date(last+'T12:00:00Z');
  const month=new Intl.DateTimeFormat('en-GB',{month:'long',timeZone:'UTC'}).format(date);
  return Number(first.slice(-2))+'–'+Number(last.slice(-2))+' '+month;
 }
 return dayLabel(first)+' – '+dayLabel(last);
}
