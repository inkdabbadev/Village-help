'use client';

import {useEffect,useRef} from 'react';

const colours=['#e5a45f','#b5392a','#2f4270','#fff3dc','#ffc271'];

/* A one-time burst of cardboard offcuts from behind Boxu. */
export function Confetti(){
 const burst=useRef<HTMLSpanElement>(null);
 useEffect(()=>{
  if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const pieces=[...burst.current!.children].map((piece,index)=>{
   const angle=-Math.PI*(.2+(index*.618%1)*.75),speed=220+(index*97%300),x=Math.cos(angle)*speed,y=Math.sin(angle)*speed,turn=(index%2?1:-1)*(420+index*31%500);
   return piece.animate([
    {transform:'translate(0,0) rotate(0) scale(.4)',opacity:1},
    {transform:`translate(${x}px,${y}px) rotate3d(1,.6,.8,${turn*.5}deg)`,opacity:1,offset:.28,easing:'cubic-bezier(.35,0,.8,.6)'},
    {transform:`translate(${x*1.5}px,${y+680}px) rotate3d(1,.6,.8,${turn*1.7}deg)`,opacity:0}
   ],{duration:2300+index*37%900,delay:250+index%6*22,easing:'cubic-bezier(.1,.8,.3,1)',fill:'both'});
  });
  return()=>pieces.forEach(piece=>piece.cancel());
 },[]);
 return <span className="confetti" ref={burst} aria-hidden="true">{Array.from({length:44},(_,index)=><i key={index} style={{background:colours[index%colours.length],width:10+index%4*4,height:14+index%3*6}}/>)}</span>;
}
