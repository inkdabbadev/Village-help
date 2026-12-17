import type {CSSProperties,RefObject} from 'react';
import Image from 'next/image';
import {ArrowDown,ArrowUpRight,AudioLines,Box,Check,Copy,Download,Footprints,LockKeyhole,Radio,RotateCcw,Share2,Sparkles,Star,Ticket,VolumeX} from 'lucide-react';
import type {AftermovePassport} from '@/lib/aftermove';
import {useRef,useState} from 'react';

const routes=[
 {id:'missions',label:'Fieldwork',icon:Box},
 {id:'streak',label:'On a roll',icon:Footprints},
 {id:'referrals',label:'Call a friend',icon:Radio},
] as const;
const rsvpLabels={pending:'Awaiting your RSVP',going:'You’re coming',declined:'Can’t make it'};
const accents=['#ffc271','#ffd79a','#f9b79c','#ffe2a0'];

function villagePattern(code:string){
 const seed=Array.from(code).reduce((value,char)=>(Math.imul(value,31)+char.charCodeAt(0))>>>0,7);
 return {
  accent:accents[seed%accents.length],
  stars:Array.from({length:18},(_,i)=>{
   const value=Math.imul(seed+i+1,2654435761)>>>0;
   return {x:5+value%90,y:7+(value>>>9)%83,size:3+(value>>>21)%9};
  }),
 };
}

type StageProps={
 passport:AftermovePassport; token:string; name:string; identity:string; ticketUrl:string;
 busy:boolean; sound:boolean; celebrating:boolean; replay:number; feedback:string;
 heading:RefObject<HTMLHeadingElement|null>;
 toggleSound:()=>void; unlock:()=>void; replayReveal:()=>void; share:()=>void; copy:()=>void; rsvp:(value:'going'|'declined')=>void;
};

export function AftermoveStage({passport,token,name,identity,ticketUrl,busy,sound,celebrating,replay,feedback,heading,toggleSound,unlock,replayReveal,share,copy,rsvp}:StageProps){
 const [route,setRoute]=useState<(typeof routes)[number]['id']>('missions');
 const [note,setNote]=useState<number|null>(null);
 const [showQR,setShowQR]=useState(false);
 const map=useRef<HTMLElement>(null);
 const section=useRef<HTMLElement>(null);
 const ticket=passport.ticket;
 const opened=Boolean(ticket?.opened);
 const firstName=name.trim().split(/\s+/)[0]||name;
 const art=villagePattern(passport.referralCode);
 const cellCount=Math.min(passport.threshold,20);
 const cells=Array.from({length:cellCount},(_,index)=>{
  const start=Math.floor(index*passport.threshold/cellCount);
  const end=Math.floor((index+1)*passport.threshold/cellCount);
  return Math.max(0,Math.min(1,(passport.stars-start)/(end-start)));
 });
 const selectedNote=passport.teasers.find(teaser=>teaser.at===note);
 const ticketImage=ticketUrl+'&inline=1&rsvp='+ticket?.rsvp+'&used='+ticket?.used;
 const power=Math.min(1,passport.stars/passport.threshold);
 const style={'--am-accent':opened?'#ffce65':art.accent,'--am-power':power} as CSSProperties;
 const routeComplete={missions:passport.missions>=passport.missionTarget,streak:passport.bestStreak>=passport.streakTarget,referrals:passport.verifiedReferrals>0};

 return <section ref={section} className={'am-room '+(opened?'am-admitted':'am-approach')+(celebrating?' am-celebrating':'')} style={style} aria-label="The Aftermove secret level">
  <header className="am-marquee"><span><Sparkles size={17}/> {opened?'Golden admission':'Secret entrance'}</span><button className="am-sound" type="button" aria-pressed={sound} onClick={toggleSound}>{sound?<AudioLines size={17}/>:<VolumeX size={17}/>} {sound?'Sound on':'Sound off'}</button></header>
  <div className="am-scene">
   <div className="am-intro">
    <div className="am-crew"><span>{passport.referralCode}</span><span>{identity}</span></div>
    <h2 ref={heading} tabIndex={-1}>{opened?<>You’re on<br/>the list.</>:<>The<br/>Aftermove</>}</h2>
    <p className="am-story">{opened?<>{firstName}, you helped get us here. There’s a place for you on the other side.</>:<>Psst, {firstName}. There’s a door behind the last moving box.</>}</p>
    {!opened&&<>
     <div className="am-meter">
      <p><strong>{passport.stars}<span> / {passport.threshold}</span></strong> verified stars</p>
      <div className="am-cells" role="progressbar" aria-label="Verified stars toward the Aftermove" aria-valuenow={Math.min(passport.stars,passport.threshold)} aria-valuemin={0} aria-valuemax={passport.threshold}>
       {cells.map((fill,index)=><span key={index} style={{'--cell-fill':(fill*100)+'%'} as CSSProperties}/>)}
      </div>
      <p>{ticket?'Your golden ticket is waiting.':passport.remaining+' '+(passport.remaining===1?'star':'stars')+' left to open the door.'}</p>
     </div>
     <button className="am-button am-primary" disabled={busy} onClick={()=>{
      if(ticket){unlock();return;}
      map.current?.focus({preventScroll:true});
      map.current?.scrollIntoView({block:'start'});
     }}>{ticket?<Ticket size={19}/>:<ArrowDown size={19}/>} {ticket?(busy?'Opening the door…':'Turn the handle'):'Explore the routes'}</button>
    </>}
    {opened&&<div className="am-actions">
     <button className="am-button am-primary" aria-expanded={showQR} type="button" onClick={()=>setShowQR(!showQR)}><Ticket size={19}/> {showQR?'Hide admission QR':'View admission QR'}</button>
     <button className="am-button" type="button" disabled={busy} onClick={share}><Share2 size={17}/> Share keepsake</button>
    </div>}
   </div>
   <div className="am-stage" key={replay}>
    <div className="am-stage-grid" aria-hidden="true"/>
    <div className="am-constellation" aria-hidden="true">
     {art.stars.map(({x,y,size},index)=><i key={index} className={opened||index<Math.floor(power*art.stars.length)?'lit':''} style={{left:x+'%',top:y+'%','--spark-size':size+'px','--spark-delay':(index%6)*.12+'s'} as CSSProperties}/>)}
    </div>
    {!opened?<div className={'am-door'+(ticket?' am-ready':'')} aria-hidden="true">
     <div className="am-doorframe"><div className="am-doorleaf"><div className="am-door-window"><Star size={46} strokeWidth={1.1}/></div><div className="am-door-handle"/></div></div>
     <span className="am-door-tape">{ticket?'Ready to open':'Sealed'}</span>
     <div className="am-box am-box-left"><Box size={23}/></div><div className="am-box am-box-right"><span>↑ ↑</span></div>
    </div>:<>
     <div className="am-disco" aria-hidden="true"><i/></div>
     <div className="am-burst" aria-hidden="true">{Array.from({length:16},(_,index)=>{
      const angle=index*Math.PI/8;
      return <i key={index} style={{'--burst-x':Math.round(Math.cos(angle)*180)+'px','--burst-y':Math.round(Math.sin(angle)*135)+'px'} as CSSProperties}/>;
     })}</div>
     <article className="am-gold-ticket" aria-label="Your golden Aftermove ticket">
      <div><span>The Aftermove</span><Star size={24} fill="currentColor"/></div>
      <p>{ticket?.reward}</p><h3>{ticket?.name}</h3><p>{identity}</p>
      <footer><span>{ticket?.number}</span><span>{ticket?.crew}</span></footer>
     </article>
     {celebrating&&<div className="am-opening" aria-hidden="true"><i/><i/></div>}
    </>}
   </div>
  </div>

  {!opened?<div className="am-explore">
   <section className="am-routes" tabIndex={-1} ref={map} aria-label="Routes to the Aftermove">
    <h3>Choose a route</h3>
    <div className="am-route-controls" role="group" aria-label="Contribution routes">
     {routes.map(({id,label,icon:Icon})=><button className="am-route" type="button" key={id} aria-pressed={route===id} onClick={()=>setRoute(id)}><Icon size={21}/>{label}{routeComplete[id]&&<Check size={16} aria-label="Milestone reached"/>}</button>)}
    </div>
    <div key={route} className="am-route-detail">
     {route==='missions'&&<><h4>{passport.missions} of {passport.missionTarget} different missions</h4><p>Each verified mission earns {passport.missionStars} stars. Finish {passport.missionTarget} different ones for {passport.milestoneStars} extra.</p>
      {passport.suggestions.length>0?<ul>{passport.suggestions.map(mission=><li key={mission.id}><a href={'/manage/'+encodeURIComponent(token)+'/book?mission='+encodeURIComponent(mission.id)}><span>{mission.designation}<small>{mission.remote?'Remote':mission.location}</small></span><ArrowUpRight size={19}/></a></li>)}</ul>:<p>There are no new mission timings for you right now.</p>}</>}
     {route==='streak'&&<><h4>Best streak: {passport.bestStreak} {passport.bestStreak===1?'day':'days'}</h4><p>Pitch in on {passport.streakTarget} consecutive days for {passport.streakStars} bonus stars. Missed days leave your best streak and stars intact.</p><p>Verified help behind the scenes earns {passport.remoteStars} stars too.</p></>}
     {route==='referrals'&&<><h4>{passport.verifiedReferrals} verified {passport.verifiedReferrals===1?'referral':'referrals'}</h4><p>You’ll earn {passport.referralStars} stars once a friend joins through your link and their contribution is verified.</p><button className="am-button" onClick={copy}><Copy size={17}/> Copy my village invite</button></>}
    </div>
   </section>
   {passport.teasers.length>0&&<section className="am-notes" aria-label="Notes under the door">
    <h3>Notes under the door</h3>
    <div className="am-note-stack">{passport.teasers.map(teaser=><button className="am-note" key={teaser.at} aria-label={(teaser.text?'Read note at ':'Locked note at ')+teaser.at+' stars'} aria-pressed={note===teaser.at} type="button" onClick={()=>setNote(note===teaser.at?null:teaser.at)}>{teaser.text?<Star size={22}/>:<LockKeyhole size={19}/>}<span>{teaser.at} stars</span></button>)}</div>
    {selectedNote&&<p className="am-note-reading" role="status">{selectedNote.text||'This note opens at '+selectedNote.at+' verified stars.'}</p>}
   </section>}
  </div>:<div className="am-after">
   <div className="am-event">
    {passport.event?<><h3>{passport.event.venue}</h3><p>{new Intl.DateTimeFormat('en-IN',{dateStyle:'full',timeStyle:'short',timeZone:'Asia/Kolkata'}).format(new Date(passport.event.startsAt))} IST</p>
     <p><strong>{ticket?.used?'Checked in':rsvpLabels[ticket?.rsvp??'pending']}</strong></p>
     {passport.event.full&&ticket?.rsvp!=='going'&&<p>The guest list is full right now.</p>}
     <div className="am-actions"><button className="am-button am-primary" disabled={busy||ticket?.used||ticket?.rsvp==='going'||passport.event.full} onClick={()=>rsvp('going')}><Check size={17}/> I’ll be there</button><button className="am-button" disabled={busy||ticket?.used||ticket?.rsvp==='declined'} onClick={()=>rsvp('declined')}>Can’t make it</button></div></>:<p className="am-classified"><LockKeyhole size={20}/> Date and venue are still classified until the move is complete and Bhuvi publishes the details.</p>}
   </div>
   {showQR&&<div className="am-admission">
    <Image unoptimized width={900} height={1200} src={ticketImage} alt={'Private admission ticket for '+ticket?.name+' with a QR code for door staff'}/>
    <a className="am-button" href={ticketUrl} download><Download size={17}/> Save private ticket</a>
   </div>}
   <div className="am-extras"><button className="am-button" onClick={()=>{replayReveal();section.current?.scrollIntoView({block:'start'});}}><RotateCcw size={17}/> Replay the reveal</button><button className="am-button" onClick={copy}><Copy size={17}/> Copy my village invite</button></div>
  </div>}
  {feedback&&<p className="am-feedback" role="status">{feedback}</p>}
 </section>;
}
