'use client';
import {useEffect,useRef,useState} from 'react';
import jsQR from 'jsqr';
import {ScanLine} from 'lucide-react';
export function Scanner({onRead,label='Scan a crew pass',cameraError='Camera unavailable. Look up the printed crew number below.'}:{onRead:(value:string)=>void;label?:string;cameraError?:string}){
 const [active,setActive]=useState(false),[wait,setWait]=useState(false),[error,setError]=useState('');
 const node=useRef<HTMLVideoElement>(null),stream=useRef<MediaStream|null>(null),attempt=useRef(0);
 const callback=useRef(onRead);
 useEffect(()=>{callback.current=onRead;},[onRead]);
 useEffect(()=>()=>{attempt.current++;stream.current?.getTracks().forEach(t=>t.stop());},[]);
 function stop(){attempt.current++;stream.current?.getTracks().forEach(t=>t.stop());stream.current=null;setActive(false);setWait(false);}
 async function open(){
  const key=++attempt.current;setWait(true);setError('');
  try{
   const camera=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
   if(attempt.current!==key){camera.getTracks().forEach(t=>t.stop());return;}
   stream.current=camera;setActive(true);
  }catch{if(attempt.current===key)setError(cameraError);}
  finally{if(attempt.current===key)setWait(false);}
 }
 useEffect(()=>{
  if(!active||!node.current)return;
  const v=node.current;
  v.srcObject=stream.current;void v.play().catch(()=>{});
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});
  if(!ctx)return;
  const timer=setInterval(()=>{
   if(v.readyState<2||!v.videoWidth)return;
   canvas.width=Math.min(v.videoWidth,560);canvas.height=Math.round(v.videoHeight*canvas.width/v.videoWidth);
   ctx.drawImage(v,0,0,canvas.width,canvas.height);
   const sample=ctx.getImageData(0,0,canvas.width,canvas.height);
   const code=jsQR(sample.data,sample.width,sample.height,{inversionAttempts:'dontInvert'});
   if(code){stop();callback.current(code.data);}
  },170);
  return()=>clearInterval(timer);
 },[active]);
 return <div>{!active?<button className="button red-button" disabled={wait} onClick={open}><ScanLine size={19}/> {wait?'Opening camera…':label}</button>:<><div className="viewfinder"><video ref={node} autoPlay muted playsInline/><div className="frame-guide"/></div><button className="button outline" onClick={stop}>Close scanner</button></>}{error&&<p className="error" role="alert">{error}</p>}</div>;
}
