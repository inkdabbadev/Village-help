'use client';

import {House, Mail, RotateCcw} from 'lucide-react';
import {getImageProps} from 'next/image';
import {useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react';
import type {LetterScene} from './letter-scene';
import {envelopeArt as art} from './envelope-art';

type Phase='closed'|'opening'|'open'|'folding';
export const {props:stampArt}=getImageProps({src:'/moving-day.webp',alt:'',width:192,height:144});
const wait=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms));
const nextFrame=()=>new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));

/* The closed envelope, ready with the page itself. The 3D one lands exactly on top of it. */
function EnvelopeFace(){
 const {writing,stamp,postmark}=art,middle=`${stamp.width/2} ${stamp.height/2}`;
 return <svg className="envelope-face" viewBox="0 0 1000 700">
  <g transform={`translate(${writing.x} ${writing.y}) rotate(${writing.turn})`}><path d={writing.words} fill={art.ink}/><path d={writing.underline} fill="none" stroke={art.ink} strokeWidth="6" strokeLinecap="round"/></g>
  <g transform={`translate(${stamp.x} ${stamp.y}) rotate(${stamp.turn} ${middle})`}>
   <path d={`M-2 4h${stamp.width+4}v${stamp.height+2}H-2Z`} fill="#46280a" opacity=".16"/><path d={`M0 0h${stamp.width}v${stamp.height}H0Z`} fill="#fffaf0"/>
   {stamp.holes.map(([x,y])=><circle key={x+','+y} cx={x} cy={y} r={stamp.tooth} fill={art.kraft}/>)}
   <image href={stampArt.src} x={stamp.border} y={stamp.border} width={stamp.width-stamp.border*2} height={stamp.height-stamp.border*2} preserveAspectRatio="none"/>
  </g>
  <g fill="none" stroke={art.ink} strokeOpacity=".62" strokeWidth="5.5" strokeLinecap="round"><path d={postmark.waves}/>{postmark.rings.map(r=><circle key={r} cx={postmark.x} cy={postmark.y} r={r}/>)}</g>
  <path d={postmark.heart} fill={art.ink} fillOpacity=".7"/>
 </svg>;
}

/** With onEnter, the letter is the first thing a visitor sees, and reading it leads on to the homepage. */
export function Letter({open,onToggle,onEnter}:{open:boolean;onToggle:()=>void;onEnter?:()=>void}){
 const section=useRef<HTMLElement>(null),canvas=useRef<HTMLCanvasElement>(null);
 const slot=useRef<HTMLSpanElement>(null),article=useRef<HTMLElement>(null),trigger=useRef<HTMLButtonElement>(null),foot=useRef<HTMLSpanElement>(null);
 const scene=useRef<LetterScene|null>(null),loading=useRef<Promise<LetterScene|null>|null>(null);
 const [phase,setPhase]=useState<Phase>('closed');
 const [lit,setLit]=useState(false);
 const now=useRef<Phase>('closed');
 const motion=useRef({clock:0,direction:0,frame:0,last:0,layoutWidth:0,layoutHeight:0,asked:0,sheet:'',tall:0});
 const change=useCallback((value:Phase)=>{now.current=value;setPhase(value);},[]);

 const place=useCallback((stage:LetterScene)=>{
  const host=section.current!,box=host.getBoundingClientRect(),mark=slot.current!.getBoundingClientRect();
  const desk=host.querySelector<HTMLElement>('.letter-desk')!;
  motion.current.layoutWidth=host.clientWidth;motion.current.layoutHeight=desk.offsetHeight;motion.current.sheet='';
  // offsetWidth ignores the hover transform on the fallback envelope.
  stage.layout(host.clientWidth,desk.offsetHeight,{x:mark.left-box.left+mark.width/2,y:mark.top-box.top+mark.height/2,width:slot.current!.offsetWidth},{width:article.current!.offsetWidth,height:article.current!.offsetHeight});
 },[]);

 /* Copies the laid-out letter onto its 3D sheet, unless that copy is already up to date. */
 const write=useCallback((stage:LetterScene)=>{
  const box=section.current!.getBoundingClientRect(),page=article.current!.getBoundingClientRect();
  const top=page.top-box.top,left=page.left-box.left,key=[top,left,page.width,page.height].map(Math.round).join();
  if(motion.current.sheet!==key)stage.prepareSheet(article.current!,top,left);
  motion.current.sheet=key;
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
    import('./letter-scene'),stamp.decode().catch(()=>{}),linen.decode().catch(()=>{})
   ]);
   if(!canvas.current)return null;
   const stage=new LetterScene(canvas.current,stamp,linen);
   scene.current=stage;place(stage);stage.render(0);
   // Hide the drawn envelope in the same frame the 3D one takes its place.
   section.current!.dataset.lit='true';setLit(true);
   return stage;
  }catch{return null;/* The flat envelope underneath still opens. */}
 })(),[place]);

 useEffect(()=>{
  const host=section.current!,state=motion.current;
  const near=new IntersectionObserver(([entry])=>{if(entry.isIntersecting){near.disconnect();void load();}},{rootMargin:'1000px'});
  near.observe(host);
  const resize=new ResizeObserver(()=>{
   const stage=scene.current;
   if(stage&&now.current==='closed'&&(host.clientWidth!==state.layoutWidth||host.querySelector<HTMLElement>('.letter-desk')!.offsetHeight!==state.layoutHeight)){place(stage);stage.render(0);}
  });
  resize.observe(host);
  return()=>{near.disconnect();resize.disconnect();cancelAnimationFrame(state.frame);state.frame=0;scene.current?.dispose();scene.current=null;loading.current=null;};
 },[load,place]);

 // Once the first screen is up, get the letter ready in a quiet moment.
 useEffect(()=>{
  if(!lit||!onEnter)return;
  let cancelled=false;
  const timer=setTimeout(async()=>{
   await document.fonts.ready;
   const stage=scene.current;
   if(cancelled||!stage||now.current!=='closed')return;
   write(stage);stage.warm();
  },350);
  return()=>{cancelled=true;clearTimeout(timer);};
 },[lit,onEnter,write]);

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
    write(stage);
    // On the welcome page nothing scrolls until the letter is open, so only what fits the screen is drawn.
    stage.extend(onEnter?Math.min(host.offsetHeight,Math.ceil(window.innerHeight*1.2)):host.offsetHeight);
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
 },[open,change,load,place,tick,write,onEnter]);

 // Opening makes room for the whole sheet. The bottom of the border glides down to the new end instead of jumping there.
 useLayoutEffect(()=>{
  const tall=section.current!.offsetHeight,grown=tall-motion.current.tall;
  if(phase==='opening'&&motion.current.tall&&grown>0)foot.current?.animate({translate:[`0 ${-grown}px`,'0 0']},{duration:1100,easing:'cubic-bezier(.6,0,.3,1)'});
  motion.current.tall=tall;
 },[phase]);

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
  {onEnter&&<><span className="poster-frame" aria-hidden="true"/><span className="poster-foot" ref={foot} aria-hidden="true"/></>}
  <canvas ref={canvas} className="letter-canvas" aria-hidden="true"/>
  <div className="letter-desk">
   {onEnter?<h1 className="letter-call">Bhuvi has a letter <span>for you.</span></h1>:<p className="letter-call">There’s a letter <span>here for you.</span></p>}
   <button type="button" className="envelope-trigger" ref={trigger} aria-expanded={open} aria-controls="bhuvi-letter" onClick={event=>{event.stopPropagation();onToggle();}}>
    <span className="envelope-slot" ref={slot} aria-hidden="true">
     <EnvelopeFace/>
    </span>
    <span className="envelope-action"><Mail size={20}/> Open Bhuvi’s letter</span>
   </button>
  </div>
  <div className="letter-reveal" id="bhuvi-letter" inert={phase!=='open'} aria-hidden={phase!=='open'}>
   <article className="letter-sheet" ref={article} tabIndex={-1}>
    <div className="letter-ask">
    <h2>Hey,</h2>
    <p>It’s been a hectic year, an even more hectic month, and a significant transition in my life. Between selling a house, moving places and figuring out a hundred things at once, life has been a little heavy lately.</p>
    <p>Somewhere along the way, I convinced myself that I had to do everything alone. I’m slowly learning that I don’t.</p>
    <p>Most of you know Karthik and how significant he is in my life. He once told me something beautifully simple:</p>
    <blockquote>“Machi, you just have to ask.”</blockquote>
    <p>Just because you’ve always managed without asking doesn’t mean you have to keep doing it that way.</p>
    <p>Something about that stayed with me.</p>
    <p className="letter-asking">So, here I am. Asking.</p>
    </div>
    <div className="letter-why">
    <p>Over the next few days, there’s a lot of packing, decluttering, moving and organising to do. And instead of doing it all alone, I want to do it with my people.</p>
    <p>I’ve built a little website where you can pick a task, choose a location, block a slot and come help. Even an hour of your time would mean a lot to me.</p>
    <p>Come over. Bring a friend. Eat some food. Play some music. Discover the ridiculously unnecessary things I’ve accumulated over the years.</p>
    <p>Let’s make a memory out of this chaos.</p>
    <p>Perhaps this move is less about changing houses and more about learning to lean on the people I love.</p>
    <p>They say it takes a village to raise a child. Apparently, it takes one to move a Bhuvi too.</p>
    <p className="signature"><span>With love,</span> Bhuvi</p>
    </div>
   </article>
   {onEnter?<button type="button" className="button red-button" onClick={onEnter}><House size={20}/> Come on in</button>:
    <button type="button" className="button fold-button" onClick={onToggle}><RotateCcw size={18}/> Put it back</button>}
  </div>
 </section>;
}
