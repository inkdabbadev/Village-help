'use client';

import {useEffect,useRef,useState} from 'react';
import {flushSync} from 'react-dom';
import {ArrowDown, Cable, Check, Coffee, CookingPot, Headset, Heart, House, Mail, Package, Pause, Play, Radio, Shirt, Sparkles, Sprout, Ticket, Truck, Zap, type LucideIcon} from 'lucide-react';
import {dayLabel,type Catalogue,type Location} from '@/lib/domain';
import type {VillageStory} from '@/lib/village-story';
import {Flow} from './registration';
import {MovingMap} from './moving-map';
import {Letter} from './letter';
import {DestinationArt} from './destination-art';
import {LivingPrint} from './living-print';
import {Flower,PosterTitle} from './poster';
import {PackedBoxes} from './packed-boxes';
import {leanCards} from './lean';

const icons:Record<string,LucideIcon>={box:Package,zap:Zap,plant:Sprout,heart:Heart,studio:Radio,home:House};
// Give the seeded roles their own picture. Anything added later uses its catalogue icon.
const portraits:Record<string,LucideIcon>={'02-cables':Cable,'04-remote':Headset,'05-kitchen':CookingPot,'06-wardrobe':Shirt,'07-logistics':Truck,'08-fuel':Coffee};
const tape=['This way up','Handle with chai','Contains seventeen cables','Fragile, like my back','Many hands, light boxes'];

// The letter greets each fresh visit once. Coming back from a crew pass goes straight to the homepage.
let welcomed=false;

export function Home({initial,initialStory,referral}:{initial:Catalogue|null;initialStory:VillageStory|null;referral?:string}){
 const [catalogue,setCatalogue]=useState(initial);
 const [story,setStory]=useState(initialStory);
 const [location,setLocation]=useState('');
 const [expanded,setExpanded]=useState(false);
 const [selected,setSelected]=useState('');
 const [inFlow,setInFlow]=useState(false);
 const [checking,setChecking]=useState(false);
 const [welcome,setWelcome]=useState(!welcomed);
 const [letterOpen,setLetterOpen]=useState(false);
 const [paused,setPaused]=useState(false);
 const [path,setPath]=useState<'all'|'there'|'remote'>('all');
 const page=useRef<HTMLElement>(null);
 const heading=useRef<HTMLHeadingElement>(null);
 const missions=catalogue?.missions||[],locations=catalogue?.locations||[];
 const filtered=missions.filter(m=>(!location||m.location_id===location)&&(path==='all'||Boolean(locations.find(l=>l.id===m.location_id)?.remote)===(path==='remote')));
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
  setPath('all');
  setLocation(site.id);
  if(selectedMission?.location_id!==site.id)setSelected('');
  requestAnimationFrame(()=>heading.current?.focus());
 }
 function scene(update:()=>void){
  const change=()=>{flushSync(update);window.scrollTo({top:0,behavior:'instant'});};
  if(!document.startViewTransition||window.matchMedia('(prefers-reduced-motion: reduce)').matches){change();return;}
  document.startViewTransition(change);
 }
 const startFlow=()=>scene(()=>{setLetterOpen(false);setInFlow(true);});
 function enterHome(){
  welcomed=true;
  // An old #letter or #missions in the address would otherwise pull the homepage down to that part.
  if(window.location.hash)window.history.replaceState(window.history.state,'',window.location.pathname+window.location.search);
  scene(()=>{setWelcome(false);setLetterOpen(false);});
  setTimeout(()=>page.current?.focus({preventScroll:true}),60);
 }
 async function retry(){
  setChecking(true);
  try{const response=await fetch('/api/catalogue',{cache:'no-store'});if(response.ok)setCatalogue(await response.json());}
  catch{/* Leave a working retry control available. */}
  finally{setChecking(false);}
 }
 if(inFlow&&catalogue)return <Flow initial={catalogue} initialMission={selected} referral={referral} onExit={()=>{
  scene(()=>setInFlow(false));
  setTimeout(()=>heading.current?.focus(),60);
 }}/>;

 if(welcome)return <main className="village-home letter-welcome"><Letter open={letterOpen} onToggle={()=>setLetterOpen(true)} onEnter={enterHome}/></main>;

 return <main className="village-home" id="top" tabIndex={-1} ref={page} data-motion={paused?'paused':'playing'}>
  <section className="invitation" id="invitation" aria-labelledby="invitation-title">
   <div className="invitation-copy">
    <PosterTitle/>
    <p className="poster-ribbon"><Flower/><span>A new home. A little help. You?</span><Flower/></p>
    {dateLabel&&<p className="poster-date">{dateLabel}</p>}
    <div className="invitation-actions">
     <a className="button red-button" href="#missions"><Ticket size={24}/> Count me in</a>
     <a className="button" href="#letter" onClick={()=>setLetterOpen(true)}><Mail size={24}/> Read my letter</a>
    </div>
   </div>
   <div className="poster-art"><LivingPrint paused={paused}/><LivingPrint paused={paused} twin/></div>
   <span className="poster-frame" aria-hidden="true"/>
   <button type="button" className="motion-toggle" aria-pressed={paused} aria-label={paused?'Play the page animations':'Pause the page animations'} onClick={()=>setPaused(!paused)}>{paused?<Play size={20} fill="currentColor"/>:<Pause size={20} fill="currentColor"/>}</button>
  </section>
  <div className="packing-tape" aria-hidden="true"><div className="tape-run">{[0,1].map(copy=><span key={copy}>{tape.map(words=><span key={words}>{words}<Package size={30} strokeWidth={2.2}/></span>)}</span>)}</div></div>
  <div className="spread"><MovingMap paused={paused} onOpenLetter={()=>setLetterOpen(true)}/></div>
  <Letter open={letterOpen} onToggle={()=>setLetterOpen(value=>!value)}/>

  <section className="spread casting" id="missions" aria-labelledby="crew-title">
      {!catalogue&&<div className="callout">The crew board couldn’t load. <button className="plain-link" disabled={checking} onClick={retry}>{checking?'Checking…':'Try again'}</button></div>}
   <div className="casting-head"><h2 id="crew-title" className="display" tabIndex={-1} ref={heading}>What’s your superpower?</h2>
   <div className="crew-paths" role="group" aria-label="How would you like to help?">{([{id:'all',title:'Show me everything',icon:Sparkles},{id:'there',title:'I’ll be there',icon:Package},{id:'remote',title:'From my corner',icon:Radio}] as const).map(option=>{const Icon=option.icon;return <button type="button" key={option.id} aria-pressed={path===option.id} onClick={()=>{setPath(option.id);setLocation('');setSelected('');setExpanded(option.id!=='all');}}><Icon size={22}/>{option.title}</button>;})}</div></div>
   {location&&<div className="crew-filter"><span>Showing <strong>{locations.find(l=>l.id===location)?.name}</strong></span><button className="plain-link" onClick={()=>setLocation('')}>Show the whole crew</button></div>}
   {catalogue&&shown.length===0&&<p>There are no open roles here right now.</p>}
   <div className="crew-tickets" role="group" aria-label="Crew identities" data-picked={Boolean(selectedMission)} {...leanCards}>
    {shown.map((m,index)=>{
     const site=locations.find(l=>l.id===m.location_id),Icon=portraits[m.id]||icons[m.icon]||Package;
     const picked=selected===m.id;
     return <button className="identity-ticket" data-lean type="button" aria-pressed={picked} key={m.id} style={{'--i':index%4} as React.CSSProperties} onClick={()=>setSelected(picked?'':m.id)}>
      <span className="box-tape" aria-hidden="true"/>
      <Icon className="box-print" strokeWidth={1.25} aria-hidden="true"/>
      <span className="identity-copy"><strong>{m.designation}</strong><span className="identity-description">{m.description}</span><span className="identity-meta">{site?.name}{m.urgent?' · Help needed':''}</span></span>
      {picked&&<span className="stamp" aria-hidden="true"><Check size={26} strokeWidth={3.4}/> That’s me</span>}
     </button>;
    })}
   </div>
   {!location&&filtered.length>4&&<button className="button outline show-crew" onClick={()=>{setExpanded(!expanded);if(expanded&&selectedMission&&!filtered.slice(0,4).includes(selectedMission))setSelected('');}}>{expanded?'Show fewer identities':<>Meet the rest of the crew <ArrowDown size={19}/></>}</button>}
   {selectedMission&&<div className="crew-next" role="status"><span><strong>{selectedMission.designation}</strong><span>{selectedDestination?.name}</span></span><button type="button" className="button" onClick={startFlow}><Ticket size={20}/> Find my crew timings</button></div>}
  </section>

  <section className="destination-band" id="destinations" aria-labelledby="destinations-title">
   <div className="spread places">
    <div className="section-opening"><h2 id="destinations-title" className="display">Where shall we meet?</h2><p>I’ll share the exact address on your private crew pass.</p>
    {locations.filter(site=>site.remote).map(site=><p className="remote-route" key={site.id}><span><Radio size={28}/> Helping from afar?</span> <button className="button" onClick={()=>{
     if(selectedMission?.location_id===site.id)startFlow();else pickLocation(site);
    }}>{selectedDestination?.id===site.id?'Choose my remote timings':`See ${site.name.toLowerCase()} roles`}</button></p>)}
    </div>
    <div className="destination-grid" {...leanCards}>
     {locations.filter(site=>!site.remote).map((site,i)=><Destination key={site.id} site={site} index={i} selected={selectedDestination?.id===site.id}
      choose={()=>{if(selectedMission?.location_id===site.id)startFlow();else pickLocation(site);}}/>)}
    </div>
   </div>
  </section>

  <section className="spread progress-spread" id="moving-progress" aria-labelledby="progress-title">
   <h2 id="progress-title" className="display">Little by little.</h2>
   {story&&story.progress.total>0?<div className="moving-progress">
    <div className="moving-count"><strong>{story.progress.completed}<span> of {story.progress.total}</span></strong><span>{story.progress.completed===story.progress.total?'All packed. Tea, anyone?':'tasks packed up by the crew so far.'}</span></div>
    <progress aria-label="Moving tasks completed" max={story.progress.total} value={story.progress.completed}/>
    <PackedBoxes total={story.progress.total} done={story.progress.completed}/>
   </div>:<p className="progress-missing">{story?'The tasks haven’t been posted yet.':'Moving progress is unavailable right now.'}</p>}
  </section>

  <section className="wall-band" aria-labelledby="wall-title"><div className="spread">
   <div className="section-opening"><h2 id="wall-title" className="display">Notes from the village.</h2><p>Leave yours from your crew pass.</p></div>
   {story?.wall.length?<div className="wall-notes">{story.wall.map(note=><figure className="wall-note" key={note.key}><blockquote>{note.message}</blockquote><figcaption>{note.signature||'Someone from the village'}</figcaption></figure>)}</div>:
    <div className="wall-notes wall-waiting"><p className="wall-note wall-empty">{story?'Room for the first note.':'The wall couldn’t load right now.'}</p><span className="wall-note" aria-hidden="true"/><span className="wall-note" aria-hidden="true"/></div>}
  </div></section>
 </main>;
}

function Destination({site,index,selected,choose}:{site:Location;index:number;selected:boolean;choose:()=>void}){
 return <div className="destination" data-lean style={{'--station':site.color,'--i':index} as React.CSSProperties}>
  <div className="destination-print" aria-hidden="true"><DestinationArt variant={index}/></div>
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
  return Number(first.slice(-2))+' – '+Number(last.slice(-2))+' '+month;
 }
 return dayLabel(first)+' – '+dayLabel(last);
}
