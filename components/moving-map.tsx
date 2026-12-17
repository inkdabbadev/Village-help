'use client';

import {useCallback,useEffect,useRef,useState} from 'react';
import {ArrowRight, Check, Heart, LockKeyhole, Mail, MapPin, Package} from 'lucide-react';

const stops=[
 {name:'The letter',title:'A little courage.',text:'From Bhuvi, with love.',link:'#letter',action:'Open the letter',icon:Mail,x:130,y:500},
 {name:'Your mission',title:'Bring your superpower.',text:'In person or from afar.',link:'#missions',action:'Find my part',icon:Package,x:392,y:330},
 {name:'The places',title:'Meet me here.',text:'Exact addresses on your private pass.',link:'#destinations',action:'Explore the places',icon:MapPin,x:628,y:520},
 {name:'Our progress',title:'Look what we’re doing.',text:'Real tasks. Done together.',link:'#moving-progress',action:'See our progress',icon:Heart,x:800,y:262},
 {name:'The Aftermove',title:'Something golden.',text:'Earn your invite in your Passport. Details stay secret until Bhuvi announces them.',link:'#missions',action:'Start with a mission',icon:LockKeyhole,x:1080,y:150},
];
const road='M-60 560 C30 560 70 530 130 500 S300 330 392 330 S520 520 628 520 S700 262 800 262 S1000 300 1080 150 S1180 40 1270 40';
const still=()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function MovingMap({onOpenLetter,paused}:{onOpenLetter:()=>void;paused:boolean}){
 const [active,setActive]=useState(0);
 const [visited,setVisited]=useState<number[]>([0]);
 const path=useRef<SVGPathElement>(null),trail=useRef<SVGPathElement>(null),truck=useRef<SVGGElement>(null),body=useRef<SVGGElement>(null);
 const drive=useRef({at:0,frame:0,marks:[] as number[],total:1,started:false});
 const stop=stops[active];

 const put=useCallback((at:number,back:boolean,bounce:number)=>{
  const state=drive.current,line=path.current!;
  state.at=at;
  const here=line.getPointAtLength(at),behind=line.getPointAtLength(Math.max(0,at-16)),ahead=line.getPointAtLength(Math.min(state.total,at+16));
  const angle=Math.atan2(ahead.y-behind.y,ahead.x-behind.x)*180/Math.PI;
  truck.current!.setAttribute('transform',`translate(${here.x} ${here.y}) rotate(${angle})`);
  body.current!.setAttribute('transform',`scale(${back?-1:1} 1) translate(0 ${-bounce})`);
  trail.current!.style.strokeDashoffset=String(state.total-at);
 },[]);

 const travel=useCallback((index:number)=>{
  const state=drive.current;
  if(!state.marks.length)return;
  cancelAnimationFrame(state.frame);
  const from=state.at,to=state.marks[index],back=to<from,length=Math.abs(to-from);
  if(still()||length<2){put(to,false,0);return;}
  const time=Math.min(2600,700+length*2.1);let began=0;
  const frame=(now:number)=>{
   began||=now;
   const x=Math.min(1,(now-began)/time),eased=x<.5?4*x**3:1-(-2*x+2)**3/2;
   put(from+(to-from)*eased,back&&x<1,Math.abs(Math.sin(now/55))*3*Math.sin(x*Math.PI));
   if(x<1)state.frame=requestAnimationFrame(frame);
  };
  state.frame=requestAnimationFrame(frame);
 },[put]);

 useEffect(()=>{
  const line=path.current!,state=drive.current;
  state.total=line.getTotalLength();
  trail.current!.style.strokeDasharray=String(state.total);
  // Find how far along the road each stop sits.
  state.marks=stops.map(({x,y})=>{
   let best=0,near=Infinity;
   for(let at=0;at<=state.total;at+=4){const p=line.getPointAtLength(at),gap=(p.x-x)**2+(p.y-y)**2;if(gap<near){near=gap;best=at;}}
   return best;
  });
  put(0,false,0);
  const seen=new IntersectionObserver(([entry])=>{if(entry.isIntersecting&&!state.started){state.started=true;travel(0);}},{threshold:.35});
  seen.observe(line.ownerSVGElement!);
  return()=>{seen.disconnect();cancelAnimationFrame(state.frame);state.started=false;};
 },[put,travel]);

 function choose(index:number){
  drive.current.started=true;
  setActive(index);setVisited(value=>value.includes(index)?value:[...value,index]);travel(index);
 }

 return <section className="atlas" aria-label="Explore the moving roadmap" data-paused={paused} style={{'--stop':active} as React.CSSProperties}>
  <h2 className="atlas-title">Pick a stop. <span>Explore.</span></h2>
  <div className="atlas-world">
   <svg className="atlas-drawing" viewBox="0 0 1200 660" aria-hidden="true">
    <defs>
     <pattern id="dots" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(32)"><circle cx="4.5" cy="4.5" r="1.7" fill="#241a16" opacity=".2"/></pattern>
     <pattern id="dots-light" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(32)"><circle cx="5" cy="5" r="2" fill="#fff3dc" opacity=".4"/></pattern>
    </defs>
    <path d="M0 600Q260 520 520 600T1200 560V660H0Z" fill="#d48a45"/><path d="M0 600Q260 520 520 600T1200 560V660H0Z" fill="url(#dots)"/>
    <path d="M700 0H1200V330Q1050 420 900 350T700 0Z" fill="url(#dots-light)"/>
    <path className="road-edge" d={road}/><path className="road" d={road} ref={path}/><path className="road-line" d={road}/><path className="road-trail" d={road} ref={trail}/>
    <g className="ink-line" transform="translate(214 455)">
     <path d="M0 90V28L52-14 104 28V90Z" fill="#fff3dc"/><path d="M-12 36 52-18 116 36 106 46 52 0-2 46Z" fill="#b5392a"/><path d="M60 90V52H86V90Z" fill="#2f4270"/><path d="M16 46H42V70H16ZM29 46V70M16 58H42" fill="#e5a45f"/><path d="M64 90V90H104V28L84 12Z" fill="url(#dots)" stroke="none"/>
     <path d="M112 90V64H142V90ZM112 64 127 58 142 64M127 64V90" fill="#e5a45f"/>
    </g>
    <g className="ink-line" transform="translate(556 322)">
     <path d="M0 84V10H116V84Z" fill="#b5392a"/><path d="M-8 14H124L112-8H4Z" fill="#2f4270"/><path d="M12 28H58V62H12ZM35 28V62" fill="#fff3dc"/><path d="M74 28H102V84H74Z" fill="#fff3dc"/><path d="M0 62V84H74V62Z" fill="url(#dots)" stroke="none"/>
    </g>
    <g className="ink-line new-home" transform="translate(872 44)">
     <path d="M0 132V46L70-8 140 46V132Z" fill="#fff3dc"/><path d="M-14 54 70-14 154 54 143 66 70 6-3 66Z" fill="#2f4270"/><path d="M54 132V84Q70 64 86 84V132Z" fill="#b5392a"/><path fill="#f2b04c" d="M16 68H42V98H16ZM29 68V98M16 83H42"/><path fill="#f2b04c" d="M98 68H124V98H98ZM111 68V98M98 83H124"/>
     <path d="M108 22V-18H124V32" fill="#b5392a"/><path className="smoke" d="M116-28Q104-40 116-52T116-76" fill="none"/>
    </g>
    {[[70,390,1],[478,262,.9],[720,610,1.1],[940,470,1.2],[1120,420,.95],[300,300,.8]].map(([x,y,s],i)=><g key={i} className="ink-line tree" transform={`translate(${x} ${y}) scale(${s})`}><g style={{animationDelay:`${-i*.9}s`}}>
     <path d="M0 0V-46" fill="none"/><path d="M0-40Q-34-46-30-78-4-76 0-40Q4-84 36-82 38-48 0-40Q-10-72 4-100 22-76 0-40Z" fill="#2f4270"/><path d="M0-20Q-20-20-24-38-4-38 0-20" fill="#2f4270"/></g></g>)}
    <g className="cloud" fill="#fff3dc"><path d="M470 120q6-30 36-24 14-30 46-14 30-10 34 20 24 2 22 20H458q-4-2 12-2Z"/></g>
    <g ref={truck} className="map-truck"><g ref={body}><g className="ink-line" transform="translate(-58 -78)">
     <path d="M4 22H36V48H4ZM20 22V30" fill="#e5a45f"/><path d="M36 8H74V48H36ZM55 8V18" fill="#e5a45f"/><path d="M10 10q10-14 26-6l-2 18H8Z" fill="#b5392a"/>
     <path d="M0 44H78V66H0Z" fill="#2f4270"/><path d="M76 24H98L114 46V66H76Z" fill="#2f4270"/><path d="M84 30H96L106 46H84Z" fill="#fff3dc"/><path d="M110 52h5v6h-5Z" fill="#fff3dc"/><path d="M0 58H114V66H0Z" fill="url(#dots)" stroke="none"/>
     <circle cx="22" cy="67" r="11" fill="#241a16"/><circle cx="22" cy="67" r="4" fill="#fff3dc"/><circle cx="92" cy="67" r="11" fill="#241a16"/><circle cx="92" cy="67" r="4" fill="#fff3dc"/>
    </g></g></g>
   </svg>
   {stops.map((item,index)=>{const Icon=item.icon;return <button key={item.name} type="button" className="atlas-stop" style={{'--x':item.x/12+'%','--y':item.y/6.6+'%'} as React.CSSProperties} aria-pressed={active===index} aria-controls="atlas-detail" onClick={()=>choose(index)}>
    <span className="atlas-pin"><Icon size={26} strokeWidth={2}/>{visited.includes(index)&&active!==index&&<Check className="atlas-visited" size={20} strokeWidth={3}/>}</span><span className="atlas-stop-name">{item.name}</span>
   </button>;})}
  </div>
  <div className="atlas-detail" id="atlas-detail" aria-live="polite" aria-atomic="true"><div key={active} className="atlas-detail-copy"><h3>{stop.title}</h3><p>{stop.text}</p><a className="button" href={stop.link} onClick={active===0?onOpenLetter:undefined}>{stop.action}<ArrowRight size={19}/></a></div></div>
 </section>;
}
