'use client';

import {useCallback, useEffect, useRef, useState} from 'react';
import type {AftermovePassport} from '@/lib/aftermove';
import {AftermoveStage} from './aftermove-stage';

export function AftermoveRoom({token,name,identity}:{token:string;name:string;identity:string}){
 const [passport,setPassport]=useState<AftermovePassport|null>(null);
 const [loading,setLoading]=useState(true);
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const [sound,setSound]=useState(false);
 const [celebrating,setCelebrating]=useState(false);
 const [replay,setReplay]=useState(0);
 const soundContext=useRef<AudioContext|null>(null);
 const heading=useRef<HTMLHeadingElement>(null);
 const focusAfterReveal=useRef(false);
 const revealTimer=useRef<number|undefined>(undefined);
 const pending=useRef(false);
 const revision=useRef(0);
 const ticketUrl='/api/aftermove/ticket?key='+encodeURIComponent(token);
 const unlocked=Boolean(passport?.ticket?.opened);

 const chime=useCallback(()=>{
  try{
   const context=soundContext.current??new AudioContext();
   soundContext.current=context;
   if(context.state==='suspended')void context.resume().catch(()=>{});
   const oscillator=context.createOscillator(),gain=context.createGain();
   oscillator.type='sine';
   oscillator.frequency.setValueAtTime(659.25,context.currentTime);
   oscillator.frequency.exponentialRampToValueAtTime(1318.5,context.currentTime+.32);
   gain.gain.setValueAtTime(.0001,context.currentTime);
   gain.gain.exponentialRampToValueAtTime(.08,context.currentTime+.035);
   gain.gain.exponentialRampToValueAtTime(.0001,context.currentTime+.58);
   oscillator.connect(gain);gain.connect(context.destination);
   oscillator.start();oscillator.stop(context.currentTime+.6);
  }catch{setMessage('Sound is unavailable in this browser. The reveal still works without it.');}
 },[]);

 function celebrate(){
  if(sound)chime();
  window.clearTimeout(revealTimer.current);
  if(window.matchMedia('(prefers-reduced-motion: reduce)').matches){
   setCelebrating(false);
   return;
  }
  setReplay(value=>value+1);
  setCelebrating(true);
  revealTimer.current=window.setTimeout(()=>setCelebrating(false),3400);
 }

 async function unlock(){
  if(pending.current)return;
  pending.current=true;
  revision.current++;
  setMessage('');
  setBusy(true);
  try{
   const response=await fetch('/api/aftermove',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({action:'open'})});
   const result=await response.json() as AftermovePassport&{error?:string};
   if(!response.ok)throw new Error(result.error||'Your ticket could not be opened yet.');
   focusAfterReveal.current=true;
   setPassport(result);
   celebrate();
  }catch(error){
   setMessage((error as Error).message||'Your ticket could not be opened just now. Try again.');
  }finally{pending.current=false;setBusy(false);}
 }

 const refresh=useCallback(async()=>{
  if(pending.current)return;
  const version=++revision.current;
  try{
   const response=await fetch('/api/aftermove',{headers:{Authorization:'Bearer '+token},cache:'no-store'});
   if(!response.ok)throw new Error(response.status===404?'This Village Passport is unavailable.':'Aftermove progress could not be refreshed.');
   const result=await response.json() as AftermovePassport;
   if(version!==revision.current)return;
   setPassport(result);
  }catch(error){if(version===revision.current)setMessage((error as Error).message||'Aftermove progress could not be loaded.');}
  finally{setLoading(false);}
 },[token]);

 useEffect(()=>{
  const first=window.setTimeout(()=>void refresh(),0);
  const timer=window.setInterval(()=>{if(document.visibilityState==='visible')void refresh();},20000);
  const onVisible=()=>{if(document.visibilityState==='visible')void refresh();};
  document.addEventListener('visibilitychange',onVisible);
  return()=>{window.clearTimeout(first);window.clearInterval(timer);document.removeEventListener('visibilitychange',onVisible);};
 },[refresh]);

 useEffect(()=>()=>{window.clearTimeout(revealTimer.current);void soundContext.current?.close().catch(()=>{});},[]);

 useEffect(()=>{
  document.body.classList.toggle('aftermove-awakened',unlocked);
  if(unlocked&&focusAfterReveal.current){
   focusAfterReveal.current=false;
   heading.current?.focus({preventScroll:true});
  }
  return()=>document.body.classList.remove('aftermove-awakened');
 },[unlocked]);

 async function rsvp(value:'going'|'declined'){
  if(pending.current)return;
  pending.current=true;revision.current++;
  setBusy(true);setMessage('');
  try{
   const response=await fetch('/api/aftermove',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({action:'rsvp',value})});
   const result=await response.json() as AftermovePassport&{error?:string};
   if(!response.ok)throw new Error(result.error||'Your RSVP could not be saved.');
   setPassport(result);setMessage(value==='going'?'You’re on the guest list.':'Your RSVP has been updated.');
  }catch(error){setMessage((error as Error).message||'Your RSVP could not be saved.');}
  finally{pending.current=false;setBusy(false);}
 }

 async function shareTicket(){
  setBusy(true);setMessage('');
  try{
   const response=await fetch(ticketUrl+'&variant=share');
   if(!response.ok)throw new Error('Your ticket image could not be prepared. Try downloading it instead.');
   const file=new File([await response.blob()],'the-aftermove-keepsake.png',{type:'image/png'});
   if(navigator.canShare?.({files:[file]})){
    try{await navigator.share({files:[file],title:'THE AFTERMOVE',text:'YOU’RE ON THE LIST.'});return;}
    catch(error){if((error as Error).name==='AbortError')return;}
   }
   const link=document.createElement('a'),url=URL.createObjectURL(file);
   link.href=url;link.download=file.name;link.click();window.setTimeout(()=>URL.revokeObjectURL(url),30000);
   setMessage('Your keepsake is ready to attach in WhatsApp.');
  }catch(error){setMessage((error as Error).message||'Your keepsake could not be shared.');}
  finally{setBusy(false);}
 }

 if(!passport)return <section className="am-room am-loading" aria-label="The Aftermove">
  <h2>The Aftermove</h2><p>{loading?'Finding the door…':message}</p>
  {!loading&&<button className="am-button" onClick={()=>{setLoading(true);void refresh();}}>Try again</button>}
 </section>;

 return <AftermoveStage passport={passport} token={token} name={name} identity={identity} ticketUrl={ticketUrl}
  busy={busy} sound={sound} celebrating={celebrating} replay={replay} heading={heading} feedback={message}
  toggleSound={()=>{setSound(!sound);if(!sound)chime();}}
  unlock={()=>void unlock()} replayReveal={celebrate} share={()=>void shareTicket()} rsvp={value=>void rsvp(value)}
  copy={async()=>{
   const link=window.location.origin+'/?ref='+encodeURIComponent(passport.referralCode);
   try{await navigator.clipboard.writeText(link);setMessage('Your village invite link is copied.');}
   catch{setMessage(link);}
  }}
 />;
}
