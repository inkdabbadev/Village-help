'use client';

import {useEffect,useId,useRef,useState,useSyncExternalStore} from 'react';
import Link from 'next/link';
import {ArrowLeft,ArrowRight,Plus} from 'lucide-react';
import {crewSeed,engravingPaths} from '@/lib/engraving';
import {dateKey,timeLabel,type Booking,type Crew} from '@/lib/domain';
import {Boxu} from './brand';

const narrow='(max-width:760px)';
const watchWidth=(update:()=>void)=>{const query=window.matchMedia(narrow);query.addEventListener('change',update);return()=>query.removeEventListener('change',update);};
/* Names set as large as their longest word allows, so a long one never breaks in half. */
const fit=(name:string)=>({'--long':Math.max(...name.split(/\s+/).map(word=>word.length))}) as React.CSSProperties;
const still=()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/*
 A passport that opens. On wide screens each leaf carries two pages and the book lies open as a
 spread. On phones every leaf is one page. --turn runs 0 to 1 per leaf and drives angle, height
 and shading together, so dragging and button presses share one motion.
*/
export function PassportBook({crew,portrait,addHref}:{crew:Crew;portrait:string;addHref:string}){
 const single=useSyncExternalStore(watchWidth,()=>window.matchMedia(narrow).matches,()=>false);
 const [at,setAt]=useState(0);
 const stage=useRef<HTMLDivElement>(null);
 const opened=useRef(false);
 const drag=useRef<null|{x:number;id:number;leaf:HTMLElement;from:number;forward:boolean;amount:number;time:number}>(null);

 const inner:{key:string;label:string;node:React.ReactNode}[]=[
  {key:'data',label:'Who you are',node:<DataPage crew={crew} portrait={portrait}/>},
  ...crew.bookings.map((booking,index)=>({key:booking.id,label:'Stop '+(index+1),node:<VisaPage booking={booking} index={index}/>})),
  {key:'more',label:'Next stop',node:<div className="page page-more"><p>Room for one more stop.</p><Link className="button outline" href={addHref}><Plus size={18}/> Pick another time</Link></div>}
 ];
 const cover={key:'cover',label:'Cover',node:<Cover number={crew.number}/>};
 const faces=single?[cover,...inner]:[cover,{key:'plate',label:'',node:<Endpaper crew={crew}/>},...inner,{key:'end',label:'',node:<Endpaper/>}];
 const leaves=single?faces.map(face=>[face]):Array.from({length:Math.ceil(faces.length/2)},(_,i)=>faces.slice(i*2,i*2+2));
 // The final spread always rests on the lining, so the last leaf never turns.
 const last=leaves.length-1,now=Math.min(at,last);
 const left=now>0&&!single?leaves[now-1][1]:undefined,right=leaves[now][0];
 const label=[left?.label,right.label].filter(Boolean).join(' and ');

 useEffect(()=>{
  if(opened.current)return;
  const box=stage.current!;let timer=0;
  const seen=new IntersectionObserver(([entry])=>{
   if(!entry.isIntersecting)return;
   seen.disconnect();timer=window.setTimeout(()=>{opened.current=true;setAt(value=>value||1);},still()?0:1100);
  },{threshold:.35});
  seen.observe(box);
  return()=>{seen.disconnect();window.clearTimeout(timer);};
 },[]);

 const go=(to:number)=>{opened.current=true;setAt(Math.max(0,Math.min(last,to)));};
 function grab(event:React.PointerEvent<HTMLDivElement>){
  if(event.button||still()||(event.target as Element).closest('a,button'))return;
  const box=event.currentTarget.getBoundingClientRect(),forward=single?true:now===0||event.clientX>box.left+box.width/2;
  drag.current={x:event.clientX,id:event.pointerId,leaf:event.currentTarget,from:now,forward,amount:0,time:event.timeStamp};
 }
 function pull(event:React.PointerEvent<HTMLDivElement>){
  const d=drag.current,box=stage.current!;
  if(!d){
   if(event.pointerType==='mouse'&&!still()){const r=box.getBoundingClientRect();box.style.setProperty('--lx',((event.clientX-r.left)/r.width).toFixed(3));box.style.setProperty('--ly',((event.clientY-r.top)/r.height).toFixed(3));}
   return;
  }
  const dx=event.clientX-d.x;
  if(!d.amount&&Math.abs(dx)<6)return;
  if(single&&!d.amount)d.forward=dx<0;
  if(!box.hasPointerCapture(event.pointerId))box.setPointerCapture(event.pointerId);
  const index=d.forward?d.from:d.from-1,leaf=box.querySelector<HTMLElement>(`[data-leaf="${index}"]`);
  if(!leaf||d.forward&&d.from>=last||index<0)return;
  d.leaf=leaf;d.amount=Math.max(.001,Math.min(1,(d.forward?-dx:dx)/(leaf.offsetWidth*(single?1:1.7))));
  leaf.dataset.held='';leaf.style.setProperty('--turn',String(d.forward?d.amount:1-d.amount));
 }
 function release(event:React.PointerEvent<HTMLDivElement>){
  const d=drag.current;drag.current=null;if(!d)return;
  const tapped=!d.amount,quick=event.timeStamp-d.time<320&&d.amount>.06;
  if(!tapped){delete d.leaf.dataset.held;d.leaf.style.removeProperty('--turn');}
  if(event.type==='pointercancel')return;
  if(tapped||quick||d.amount>.32)go(d.from+(d.forward?1:-1));
 }

 return <div className="passport" role="group" aria-roledescription="passport booklet" aria-label={'Passport pages for '+crew.name}
  onKeyDown={event=>{if(event.key==='ArrowRight')go(now+1);if(event.key==='ArrowLeft')go(now-1);}}>
  <div className="book-stage" ref={stage} data-single={single} data-shut={now===0} onPointerDown={grab} onPointerMove={pull} onPointerUp={release} onPointerCancel={release}
   onPointerLeave={event=>{if(!drag.current){event.currentTarget.style.removeProperty('--lx');event.currentTarget.style.removeProperty('--ly');}}}>
   <div className="book" style={{'--leaves':leaves.length} as React.CSSProperties}>
    {leaves.map((pages,index)=><div className="leaf" key={pages[0].key} data-leaf={index} data-turned={index<now} style={{'--i':index} as React.CSSProperties}>
     <div className="leaf-side leaf-front" data-cover={index===0} inert={index!==now}>{pages[0].node}</div>
     <div className="leaf-side leaf-back" inert={single||index!==now-1}>{pages[1]?.node||<div className="page"/>}</div>
    </div>)}
   </div>
  </div>
  <div className="book-controls">
   <button type="button" aria-label="Previous page" disabled={now===0} onClick={()=>go(now-1)}><ArrowLeft size={22}/></button>
   <span aria-live="polite">{label}</span>
   <button type="button" aria-label="Next page" disabled={now===last} onClick={()=>go(now+1)}><ArrowRight size={22}/></button>
  </div>
 </div>;
}

function Cover({number}:{number:string}){
 return <div className="page page-cover"><div className="foil-print">
  <p className="cover-title">Village Passport</p>
  <svg viewBox="0 0 240 240" className="cover-crest" aria-hidden="true">
   {Array.from({length:36},(_,i)=><path key={i} d={`M120 ${i%2?12:4}V${i%2?24:27}`} transform={`rotate(${i*10} 120 120)`} strokeWidth="3"/>)}
   <circle cx="120" cy="120" r="84" strokeWidth="3"/><circle cx="120" cy="120" r="77" strokeWidth="1.5"/>
   <path d="M76 96 120 82l46 13-6 56-40 13-39-12zM76 96l46 14 44-15M122 110v54M110 86l45 13M92 121v5m13-1v5m-15 5q7 8 14 2" strokeWidth="4.5"/>
   {[1,-1].map(side=><g key={side} transform={side<0?'translate(240 0) scale(-1 1)':undefined} strokeWidth="3"><path d="M124 190q32-2 48-28"/>{[0,1,2].map(k=><path key={k} transform={`translate(${140+k*13} ${184-k*9}) rotate(${-42-k*9})`} d="M0 0q8-9 18 0q-10 9-18 0"/>)}</g>)}
  </svg>
  <p className="cover-number">{number}</p>
 </div></div>;
}

function Endpaper({crew}:{crew?:Crew}){
 return <div className="page page-lining">{crew&&<div className="bookplate"><span>This passport belongs to</span><strong style={fit(crew.name)}>{crew.name}</strong></div>}</div>;
}

function DataPage({crew,portrait}:{crew:Crew;portrait:string}){
 const letters=(value:string)=>value.normalize('NFKD').toUpperCase().replace(/[^A-Z0-9]+/g,'<').replace(/^<|<$/g,'');
 const line=(value:string)=>(value+'<'.repeat(26)).slice(0,26);
 return <div className="page page-data">
  <svg className="page-engraving" viewBox="0 0 380 540" preserveAspectRatio="none" aria-hidden="true">{engravingPaths(crewSeed(crew.number),380,30,470,30).map((d,i)=><path key={i} d={d}/>)}</svg>
  <div className="data-photo">{crew.photo?
   // eslint-disable-next-line @next/next/no-img-element
   <img src={portrait} alt={'Portrait of '+crew.name} draggable={false}/>:<Boxu/>}</div>
  <p className="data-name" style={fit(crew.name)}>{crew.name}</p>
  <dl><div><dt>Crew identity</dt><dd>{crew.designation}</dd></div><div><dt>Number</dt><dd>{crew.number}</dd></div><div><dt>Stops</dt><dd>{crew.bookings.filter(b=>b.status!=='cancelled').length}</dd></div></dl>
  <p className="data-code" aria-hidden="true">{line('P<VLG'+letters(crew.name))}<br/>{line(letters(crew.number)+'<MOVE<26')}</p>
 </div>;
}

const outlines=[
 <><rect x="14" y="44" width="272" height="212" rx="14"/><rect x="25" y="55" width="250" height="190" rx="8" strokeWidth="3"/></>,
 <><circle cx="150" cy="150" r="136"/><circle cx="150" cy="150" r="125" strokeWidth="3"/></>,
 <><path d="M82 24h136l70 126-70 126H82L12 150z"/><path d="M89 36h122l63 114-63 114H89L26 150z" strokeWidth="3"/></>,
 <><ellipse cx="150" cy="150" rx="142" ry="112"/><ellipse cx="150" cy="150" rx="131" ry="101" strokeWidth="3"/></>
];
function VisaPage({booking:b,index}:{booking:Booking;index:number}){
 const id=useId().replace(/[^\w-]/g,'');
 const shape=outlines[(b.locationId.charCodeAt(0)-97+4*99)%4];
 const day=b.start?Number(dateKey(b.start).slice(-2)):null;
 const month=b.start?new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',month:'short',weekday:'short'}).formatToParts(new Date(b.start)):[];
 const part=(type:string)=>month.find(p=>p.type===type)?.value;
 const cancelled=b.status==='cancelled';
 return <div className="page page-visa" style={{'--ink-pad':b.color,'--tilt':[-8,6,-5,9][index%4]+'deg'} as React.CSSProperties}>
  <p className="visa-title">{b.mission}</p>
  <svg className="visa-stamp" viewBox="0 0 300 300" aria-hidden="true" data-cancelled={cancelled}>
   <filter id={id} x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency=".045" numOctaves="3" seed={index+3} result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="3.5" result="rough"/><feTurbulence type="fractalNoise" baseFrequency=".5" numOctaves="2" seed={index+9}/><feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -7 4.6"/><feComposite in="rough" operator="in"/></filter>
   <g filter={`url(#${id})`}><g fill="none" stroke="currentColor" strokeWidth="7" strokeLinejoin="round">{shape}</g>
    <text x="150" y="103" className="stamp-place" textLength={b.location.length>13?200:undefined} lengthAdjust="spacingAndGlyphs">{b.location}</text>
    {day?<><text x="150" y="181" className="stamp-day">{day}</text><text x="150" y="214" className="stamp-small">{part('weekday')}, {part('month')}</text></>:<text x="150" y="172" className="stamp-any">Any time</text>}
   </g>
  </svg>
  <p className="visa-time">{cancelled?'Cancelled':b.start&&b.end?timeLabel(b.start)+'–'+timeLabel(b.end):'Flexible timing'}</p>
 </div>;
}
