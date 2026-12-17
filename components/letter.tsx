'use client';

import {Heart, House, Mail, RotateCcw} from 'lucide-react';
import {getImageProps} from 'next/image';
import {useCallback,useEffect,useRef,useState} from 'react';
import type {LetterScene} from './letter-scene';

type Phase='closed'|'opening'|'open'|'folding';
const {props:stampArt}=getImageProps({src:'/moving-day.webp',alt:'',width:192,height:144});
const wait=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms));
const nextFrame=()=>new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));

/** With onEnter, the letter is the first thing a visitor sees, and reading it leads on to the homepage. */
export function Letter({open,onToggle,onEnter}:{open:boolean;onToggle:()=>void;onEnter?:()=>void}){
 const section=useRef<HTMLElement>(null),canvas=useRef<HTMLCanvasElement>(null);
 const slot=useRef<HTMLSpanElement>(null),article=useRef<HTMLElement>(null),trigger=useRef<HTMLButtonElement>(null);
 const scene=useRef<LetterScene|null>(null),loading=useRef<Promise<LetterScene|null>|null>(null);
 const [phase,setPhase]=useState<Phase>('closed');
 const [lit,setLit]=useState(false);
 const now=useRef<Phase>('closed');
 const motion=useRef({clock:0,direction:0,frame:0,last:0,layoutWidth:0,asked:0});
 const change=useCallback((value:Phase)=>{now.current=value;setPhase(value);},[]);

 const place=useCallback((stage:LetterScene)=>{
  const host=section.current!,box=host.getBoundingClientRect(),mark=slot.current!.getBoundingClientRect();
  const desk=host.querySelector<HTMLElement>('.letter-desk')!;
  motion.current.layoutWidth=host.clientWidth;
  // offsetWidth ignores the hover transform on the fallback envelope.
  stage.layout(host.clientWidth,desk.offsetHeight,{x:mark.left-box.left+mark.width/2,y:mark.top-box.top+mark.height/2,width:slot.current!.offsetWidth},{width:article.current!.offsetWidth,height:article.current!.offsetHeight});
 },[]);

 const tick=useCallback(()=>{
  const state=motion.current;
  if(state.frame)return;
  state.last=0;
  const frame=(time:number)=>{
   state.frame=0;
   const stage=scene.current;if(!stage)return;
   const dt=Math.min(.05,(time-(state.last||time))/1000);state.last=time;
   const moving=stage.drift(dt);
   if(state.direction){
    state.clock+=dt*(state.direction>0?1:-1.75);
    const end=stage.duration;
    if(state.direction>0&&state.clock>=end){
     state.clock=end;state.direction=0;stage.render(end);change('open');
     return;
    }
    if(state.direction<0&&state.clock<=0){
     state.clock=0;state.direction=0;stage.render(0);change('closed');
     requestAnimationFrame(()=>{stage.extend(section.current!.querySelector<HTMLElement>('.letter-desk')!.offsetHeight);stage.render(0);trigger.current?.focus({preventScroll:true});});
     return;
    }
   }
   stage.render(state.clock);
   if(state.direction||moving)state.frame=requestAnimationFrame(frame);
  };
  state.frame=requestAnimationFrame(frame);
 },[change]);

 const load=useCallback(()=>loading.current??=(async()=>{
  if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)return null;
  try{
   const stamp=new window.Image();stamp.src=stampArt.src;
   const linen=new window.Image();linen.src='/linen.webp';
   const [{LetterScene}]=await Promise.all([
    import('./letter-scene'),stamp.decode().catch(()=>{}),linen.decode().catch(()=>{}),
    document.fonts.load('700 60px Caveat'),document.fonts.load('600 40px Caveat')
   ]);
   if(!canvas.current)return null;
   const stage=new LetterScene(canvas.current,stamp,linen);
   scene.current=stage;place(stage);stage.render(0);setLit(true);
   return stage;
  }catch{return null;/* The flat envelope underneath still opens. */}
 })(),[place]);

 useEffect(()=>{
  const host=section.current!,state=motion.current;
  const near=new IntersectionObserver(([entry])=>{if(entry.isIntersecting){near.disconnect();void load();}},{rootMargin:'1000px'});
  near.observe(host);
  const resize=new ResizeObserver(()=>{
   const stage=scene.current;
   if(stage&&now.current==='closed'&&host.clientWidth!==state.layoutWidth){place(stage);stage.render(0);}
  });
  resize.observe(host);
  return()=>{near.disconnect();resize.disconnect();cancelAnimationFrame(state.frame);state.frame=0;scene.current?.dispose();scene.current=null;loading.current=null;};
 },[load,place]);

 useEffect(()=>{
  const state=motion.current,host=section.current!;
  let cancelled=false;
  const run=async()=>{
   if(open&&(now.current==='open'||now.current==='opening')||!open&&(now.current==='closed'||now.current==='folding'))return;
   if(now.current==='opening'||now.current==='folding'){state.direction=open?1:-1;change(open?'opening':'folding');tick();return;}
   const stage=await Promise.race([load(),wait(2600).then(()=>null)]);
   if(cancelled)return;
   if(!stage){change(open?'open':'closed');if(!open)host.scrollIntoView({block:'start'});return;}
   await document.fonts.ready;
   if(host.clientWidth!==state.layoutWidth)place(stage);
   const sheet=()=>{
    const box=host.getBoundingClientRect(),page=article.current!.getBoundingClientRect();
    stage.prepareSheet(article.current!,page.top-box.top,page.left-box.left);
    stage.extend(host.offsetHeight);
   };
   stage.point(0,0,0);
   if(open){
    state.asked=performance.now();change('opening');await nextFrame();await nextFrame();
    if(cancelled)return;
    sheet();state.clock=0;stage.render(0);
    host.scrollIntoView({block:'start',behavior:'smooth'});
    for(let i=0;i<14&&Math.abs(host.getBoundingClientRect().top)>window.innerHeight*.25;i++)await wait(100);
   }else{
    sheet();state.clock=stage.duration;stage.render(state.clock);change('folding');
    host.scrollIntoView({block:'start',behavior:'smooth'});
    for(let i=0;i<9&&Math.abs(host.getBoundingClientRect().top)>window.innerHeight*.3;i++)await wait(100);
   }
   if(cancelled)return;
   state.direction=open?1:-1;tick();
  };
  void run();
  return()=>{cancelled=true;};
 },[open,change,load,place,tick]);

 // The sheet only becomes focusable once the open state has rendered.
 useEffect(()=>{if(phase==='open')article.current?.focus({preventScroll:true});},[phase]);

 function lean(event:React.PointerEvent,lift:number){
  if(now.current!=='closed'||!scene.current||event.pointerType!=='mouse')return;
  const box=section.current!.getBoundingClientRect();
  scene.current.point((event.clientX-box.left)/box.width*2-1,(event.clientY-box.top)/window.innerHeight*2-1,lift);
  tick();
 }

 return <section className="letter-band" id="letter" aria-label="A letter from Bhuvi" data-phase={phase} data-lit={lit} ref={section}
  onPointerMove={event=>lean(event,(event.target as Element).closest('.envelope-trigger')?1:0)}
  onClick={()=>{if(now.current==='opening'&&scene.current&&performance.now()-motion.current.asked>600)motion.current.clock=Math.max(motion.current.clock,scene.current.duration-.02);}}>
  {onEnter&&<span className="poster-frame" aria-hidden="true"/>}
  <canvas ref={canvas} className="letter-canvas" aria-hidden="true"/>
  <div className="letter-desk">
   {onEnter?<h1 className="letter-call">Bhuvi has a letter <span>for you.</span></h1>:<p className="letter-call">There’s a letter <span>here for you.</span></p>}
   <button type="button" className="envelope-trigger" ref={trigger} aria-expanded={open} aria-controls="bhuvi-letter" onClick={event=>{event.stopPropagation();onToggle();}}>
    <span className="envelope-slot" ref={slot} aria-hidden="true">
     <span className="flat-envelope"><span className="flat-flap"/><span className="flat-seal"><Heart size={26} fill="currentColor"/></span></span>
    </span>
    <span className="envelope-action"><Mail size={20}/> Open Bhuvi’s letter</span>
   </button>
  </div>
  <div className="letter-reveal" id="bhuvi-letter" inert={phase!=='open'} aria-hidden={phase!=='open'}>
   <article className="letter-sheet" ref={article} tabIndex={-1}>
    <div className="letter-ask">
    <h2>So, I’m asking.</h2>
    <p>Karthik told me something very simple the other day that stayed with me.</p>
    <blockquote>“Machi, you just have to ask.”</blockquote>
    </div>
    <div className="letter-why">
    <p>Just because I’ve done things for people without them having to ask doesn’t mean I should expect the same. People aren’t always going to know when I need help. I need to tell them.</p>
    <p>Somewhere along the way, I had forgotten that asking for help was even an option. That I didn’t have to figure everything out by myself.</p>
    <p>So, this is me learning to ask. And this little website is my rather elaborate, very Bhuvi way of doing it.</p>
    <p>If you’ve got an hour to pack, declutter, or keep me company while I decide whether I need seventeen cables, I’d love to see you.</p>
    <p className="signature">Love, Bhuvi</p>
    </div>
   </article>
   {onEnter?<button type="button" className="button red-button" onClick={onEnter}><House size={20}/> Come on in</button>:
    <button type="button" className="button fold-button" onClick={onToggle}><RotateCcw size={18}/> Put it back</button>}
  </div>
 </section>;
}
