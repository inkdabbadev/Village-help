'use client';

import {useCallback,useEffect,useRef,useState} from 'react';
import Image from 'next/image';
import {RotateCw} from 'lucide-react';

type Point={x:number;y:number;px:number;py:number;w:number};
const step=1/120,links=9;
const clamp=(value:number,low:number,high:number)=>Math.min(high,Math.max(low,value));

/*
 The crew pass on a lanyard. The strap is a chain of points under gravity (Verlet integration)
 with the card as the heavy weight at the end, so it swings, snaps taut and settles by itself.
 The loop sleeps as soon as everything is still.
*/
export function CrewBadge({src,onError}:{src:string;onError:()=>void}){
 const host=useRef<HTMLDivElement>(null),card=useRef<HTMLDivElement>(null),clip=useRef<SVGGElement>(null);
 const strap=useRef<SVGPathElement>(null),edge=useRef<SVGPathElement>(null);
 const [flipped,setFlipped]=useState(false);
 const state=useRef({points:[] as Point[],frame:0,last:0,spare:0,yaw:0,spin:0,side:0,lean:0,pitch:0,tip:0,grab:null as null|{x:number;y:number;id:number},pointer:{x:0,y:0},travel:0,height:500,length:150,calm:false});

 const draw=useCallback(()=>{
  const s=state.current,p=s.points;if(!p.length)return;
  const hook=p[links],weight=p[links+1];
  const angle=Math.atan2(weight.x-hook.x,weight.y-hook.y);
  let d=`M${p[0].x.toFixed(1)} ${p[0].y.toFixed(1)}`;
  for(let i=1;i<links;i++){const n=p[i+1],end=i===links-1;d+=`Q${p[i].x.toFixed(1)} ${p[i].y.toFixed(1)} ${(end?n.x:(p[i].x+n.x)/2).toFixed(1)} ${(end?n.y:(p[i].y+n.y)/2).toFixed(1)}`;}
  strap.current?.setAttribute('d',d);edge.current?.setAttribute('d',d);
  const turn=-angle*180/Math.PI;
  clip.current?.setAttribute('transform',`translate(${hook.x.toFixed(1)} ${hook.y.toFixed(1)}) rotate(${(turn*.6).toFixed(2)})`);
  const face=card.current;
  if(face){
   face.style.transform=`translate3d(${hook.x.toFixed(2)}px,${(hook.y+22).toFixed(2)}px,0) translateX(-50%) rotateZ(${turn.toFixed(2)}deg) rotateY(${s.yaw.toFixed(2)}deg) rotateX(${s.tip.toFixed(2)}deg)`;
   face.style.setProperty('--foil',((s.yaw%180)*2.2+turn*3+s.tip*4).toFixed(1));
   face.style.setProperty('--glare',(50+(s.yaw%180)*1.6+turn*2).toFixed(1)+'%');
  }
 },[]);

 const advance=useCallback(()=>{
  const s=state.current,p=s.points,weight=p[links+1],anchor=p[0];
  for(let i=1;i<p.length;i++){
   const q=p[i],vx=(q.x-q.px)*.989,vy=(q.y-q.py)*.994;
   q.px=q.x;q.py=q.y;q.x+=vx;q.y+=vy+3000*step*step;
  }
  if(s.grab){
   const reach=(s.length+s.height/2)*1.08,x=s.pointer.x-s.grab.x-anchor.x,y=s.pointer.y-s.grab.y-anchor.y,far=Math.hypot(x,y),k=far>reach?reach/far:1;
   weight.x+=(anchor.x+x*k-weight.x)*.34;weight.y+=(anchor.y+y*k-weight.y)*.34;
  }
  for(let pass=0;pass<14;pass++)for(let i=0;i<p.length-1;i++){
   const a=p[i],b=p[i+1],rest=i===links?s.height/2:s.length/links;
   const dx=b.x-a.x,dy=b.y-a.y,now=Math.hypot(dx,dy)||1;
   // Cloth goes slack but never stretches. The card itself is rigid.
   if(i<links&&now<rest)continue;
   const wa=i?a.w:0,wb=i===links&&s.grab?.0001:b.w,off=(now-rest)/now/(wa+wb);
   a.x+=dx*off*wa;a.y+=dy*off*wa;b.x-=dx*off*wb;b.y-=dy*off*wb;
  }
  const speed=(weight.x-weight.px)/step,fall=(weight.y-weight.py)/step;
  const target=s.side*180+s.lean+clamp(speed*.045,-38,38);
  s.spin+=((target-s.yaw)*70-s.spin*9)*step;s.yaw+=s.spin*step;
  s.tip+=(s.pitch+clamp(-fall*.016,-14,14)-s.tip)*.07;
 },[]);

 const wake=useCallback(()=>{
  const s=state.current;
  if(s.frame||!s.points.length)return;
  s.last=0;
  const frame=(time:number)=>{
   s.frame=0;
   const first=!s.last;
   s.spare+=Math.min(.05,(time-(s.last||time))/1000);s.last=time;
   while(s.spare>=step){advance();s.spare-=step;}
   draw();
   const moving=s.points.reduce((sum,q)=>sum+Math.abs(q.x-q.px)+Math.abs(q.y-q.py),0);
   const turning=Math.abs(s.spin)+Math.abs(s.side*180+s.lean-s.yaw)+Math.abs(s.pitch-s.tip);
   if(first||s.grab||moving>.05||turning>.08)s.frame=requestAnimationFrame(frame);
  };
  s.frame=requestAnimationFrame(frame);
 },[advance,draw]);

 const hang=useCallback((drop:boolean)=>{
  const s=state.current,box=host.current!,height=card.current!.offsetHeight;
  s.height=height;s.length=Math.max(90,parseFloat(getComputedStyle(box).getPropertyValue('--strap'))||150);
  const x=box.clientWidth/2;
  s.points=Array.from({length:links+2},(_,i)=>{
   const along=i>links?s.length+height/2:s.length*i/links;
   const px=x+(drop?along*.2:0),y=drop?along*.5-height*.9*(i?1:0):along;
   return {x:px,y:i?y:0,px,py:i?y:0,w:i>links?.1:1};
  });
  s.points[0].x=s.points[0].px=x;
  draw();
 },[draw]);

 useEffect(()=>{
  const s=state.current,box=host.current!;
  s.calm=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let width=box.clientWidth;
  hang(!s.calm);box.dataset.hung='true';
  if(!s.calm)wake();
  const resize=new ResizeObserver(()=>{if(card.current&&box.clientWidth&&box.clientWidth!==width){width=box.clientWidth;hang(false);}});
  resize.observe(box);
  return()=>{resize.disconnect();cancelAnimationFrame(s.frame);s.frame=0;};
 },[hang,wake]);

 function flip(){
  const s=state.current;
  s.side+=1;setFlipped(s.side%2===1);
  if(s.calm){s.yaw=s.side*180;draw();}else{s.spin+=160;wake();}
 }
 const local=(event:React.PointerEvent)=>{const box=host.current!.getBoundingClientRect();return {x:event.clientX-box.left,y:event.clientY-box.top};};

 return <div className="badge">
  <div className="badge-stage" ref={host}>
   <svg className="badge-strap" aria-hidden="true">
    <path ref={edge} className="strap-edge"/><path ref={strap} id="strap-path" className="strap-cloth"/>
    <text dy="6"><textPath href="#strap-path" startOffset="10">The Village Crew ♥ The Village Crew ♥</textPath></text>
    <g ref={clip}><rect x="-21" y="-9" width="42" height="17" rx="4" className="clip-metal"/><path d="M0 8V15M0 14a9 9 0 1 1-.1 0" className="clip-ring"/></g>
   </svg>
   <div className="badge-card" ref={card}
    onPointerDown={event=>{
     const s=state.current;if(s.calm||event.button)return;
     const at=local(event),weight=s.points[links+1];
     s.grab={x:at.x-weight.x,y:at.y-weight.y,id:event.pointerId};s.pointer=at;s.travel=0;s.lean=0;s.pitch=0;
     event.currentTarget.setPointerCapture(event.pointerId);wake();
    }}
    onPointerMove={event=>{
     const s=state.current,at=local(event);
     if(s.grab){s.travel+=Math.abs(at.x-s.pointer.x)+Math.abs(at.y-s.pointer.y);s.pointer=at;return;}
     if(s.calm||event.pointerType!=='mouse')return;
     const hook=s.points[links];
     s.lean=clamp((at.x-hook.x)/card.current!.offsetWidth,-.5,.5)*26;s.pitch=-clamp((at.y-hook.y)/s.height-.5,-.5,.5)*14;wake();
    }}
    onPointerLeave={()=>{const s=state.current;if(!s.grab){s.lean=0;s.pitch=0;wake();}}}
    onPointerUp={()=>{const s=state.current;if(s.grab&&s.travel<7)flip();s.grab=null;wake();}}
    onPointerCancel={()=>{state.current.grab=null;wake();}}>
    <div className="badge-face badge-front" aria-hidden={flipped}>{
     // eslint-disable-next-line @next/next/no-img-element
     <img className="printed-pass" src={src} width={840} height={1176} draggable={false} alt="Your printed crew pass" onError={onError}/>
    }<span className="badge-foil"/><span className="badge-glare"/></div>
    <div className="badge-face badge-back" aria-hidden={!flipped}>
     <p>It takes a village to move a Bhuvi.</p>
     <Image src="/moving-day.webp" alt="Friends carrying boxes, a lamp and a plant beside a loaded truck" width={900} height={675} sizes="300px" draggable={false}/>
     <span className="badge-glare"/>
    </div>
   </div>
  </div>
  <button type="button" className="plain-link badge-flip" aria-pressed={flipped} onClick={flip}><RotateCw size={18}/> Turn the card over</button>
 </div>;
}
