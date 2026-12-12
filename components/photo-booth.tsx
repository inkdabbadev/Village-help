'use client';
import {useEffect,useRef,useState} from 'react';
import {Camera, RotateCcw, Upload, X} from 'lucide-react';
import {Boxu} from './brand';

type Props={photo:Blob|null;setPhoto:(file:Blob|null)=>void;share:boolean;setShare:(value:boolean)=>void};
const filters:Record<string,string>={'Original':'none','Vintage warm':'sepia(.3) saturate(1.27)','Black and white':'grayscale(1)','Retro film':'contrast(1.2) saturate(.68)','Soft duotone':'grayscale(1) sepia(.57) saturate(1.42)'};
export function PhotoBooth({photo,setPhoto,share,setShare}:Props){
 const video=useRef<HTMLVideoElement>(null),stream=useRef<MediaStream|null>(null),generation=useRef(0),captureTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
 const [camera,setCamera]=useState(false),[pending,setPending]=useState(false),[count,setCount]=useState(0);
 const [error,setError]=useState(''),[original,setOriginal]=useState<Blob|null>(null),[preview,setPreview]=useState('');
 const [filter,setFilter]=useState('Original'),[zoom,setZoom]=useState(1),[x,setX]=useState(50),[y,setY]=useState(50);
 function release(){
  generation.current++;
  if(captureTimer.current) clearTimeout(captureTimer.current);
  stream.current?.getTracks().forEach(track=>track.stop());
  stream.current=null;
 }
 useEffect(()=>()=>{generation.current++;if(captureTimer.current)clearTimeout(captureTimer.current);stream.current?.getTracks().forEach(track=>track.stop());},[]);
 useEffect(()=>{
  if(camera&&video.current&&stream.current) {video.current.srcObject=stream.current;void video.current.play().catch(()=>{});}
 },[camera]);
 const source=original||photo;
 useEffect(()=>{
  if(!source) return;
  const url=URL.createObjectURL(source);
  const timer=setTimeout(()=>setPreview(url),0);
  return ()=>{clearTimeout(timer);URL.revokeObjectURL(url);};
 },[source]);
 useEffect(()=>{
  if(!original) return;
  let current=true;
  void new Promise<HTMLImageElement>((resolve,reject)=>{
   const url=URL.createObjectURL(original),image=new Image();
   image.onload=()=>{URL.revokeObjectURL(url);resolve(image);};
   image.onerror=()=>{URL.revokeObjectURL(url);reject(new Error('image'));};
   image.src=url;
  }).then(image=>{
   if(!current)return;
   const w=image.naturalWidth,h=image.naturalHeight;
   const size=Math.min(w,h)/zoom;
   const canvas=document.createElement('canvas'); canvas.width=canvas.height=Math.min(1024,Math.max(1,Math.floor(size)));
   const ctx=canvas.getContext('2d');
   if(!ctx) throw new Error('canvas');
   ctx.filter=filters[filter];
   ctx.drawImage(image,(w-size)*x/100,(h-size)*y/100,size,size,0,0,canvas.width,canvas.height);
   canvas.toBlob(blob=>{if(current){if(blob)setPhoto(blob);else setError('Could not prepare this photo. Please choose another.');}},'image/jpeg',.84);
  }).catch(()=>{if(current)setError('This format could not be opened. Try a JPG, PNG or WebP.');});
  return ()=>{current=false;};
 },[original,filter,zoom,x,y,setPhoto]);
 async function open(){
  release();setError('');setPending(true);
  const attempt=generation.current;
  try {
   if(!navigator.mediaDevices?.getUserMedia) throw new Error('missing');
   const next=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'user'},width:{ideal:1280}},audio:false});
   if(generation.current!==attempt){next.getTracks().forEach(t=>t.stop());return;}
   stream.current=next;
   setCamera(true);
  }catch{if(generation.current===attempt)setError('Camera unavailable. Try your phone’s camera or upload a photo.');}
  finally{if(generation.current===attempt)setPending(false);}
 }
 function snap(){
  if(!video.current?.videoWidth){setError('The viewfinder is still warming up.');return;}
  setError('');
  const run=(n:number)=>{
   setCount(n);
   if(n>0){captureTimer.current=setTimeout(()=>run(n-1),1000);return;}
   const v=video.current;
   if(!v){release();setCamera(false);return;}
   const canvas=document.createElement('canvas'),scale=Math.min(1,1400/Math.max(v.videoWidth,v.videoHeight));
   canvas.width=v.videoWidth*scale;canvas.height=v.videoHeight*scale;
   const ctx=canvas.getContext('2d');ctx?.translate(canvas.width,0);ctx?.scale(-1,1);ctx?.drawImage(v,0,0,canvas.width,canvas.height);
   release();setCamera(false);
   canvas.toBlob(blob=>{if(blob){setOriginal(blob);setFilter('Original');}else setError('Could not capture the photo. Try uploading instead.');},'image/jpeg',.92);
  };run(3);
 }
 function pick(file?:File){
  if(!file) return;
  release();setCamera(false);setCount(0);setPending(false);
  if(file.size>15_000_000||!['image/jpeg','image/png','image/webp'].includes(file.type)){
   setError('Choose a JPG, PNG or WebP up to 15 MB.');return;
  }
  setError('');setOriginal(file);setFilter('Original');setZoom(1);setX(50);setY(50);
 }
 function remove(){
  release();setCamera(false);setPending(false);setCount(0);setError('');setOriginal(null);setPhoto(null);setShare(false);
 }
 return <div className="photo-booth">
 <div><h3>SAY CARDBOARD!</h3><p>No passport-photo seriousness required.</p></div>
 <div className="viewfinder">
 {camera?<><video ref={video} autoPlay muted playsInline/><div className="frame-guide"/>{count>0&&<span className="count" aria-live="polite">{count}</span>}</>:source&&preview?
 // eslint-disable-next-line @next/next/no-img-element
 <img src={preview} alt="Your current portrait" style={{objectPosition:x+'% '+y+'%',transform:'scale('+zoom+')',transformOrigin:x+'% '+y+'%',filter:original?filters[filter]:'none'}}/>:<Boxu/>}
 </div>
 {error&&<p className="error" role="alert">{error} {error.startsWith('Camera')&&<span>If you’re in WhatsApp, use its menu to open this page in your browser.</span>}</p>}
 <div className="photo-actions">
 {camera?<><button type="button" className="button red-button" disabled={count>0} onClick={snap}><Camera size={17}/> Take photo</button><button type="button" className="button outline" onClick={()=>{release();setCamera(false);setCount(0);}}>Cancel camera</button></>:<>
 <button type="button" className="button outline" disabled={pending} onClick={open}><Camera size={17}/> {pending?'Opening camera…':source?'Retake':'Open camera'}</button>
 <label className="button outline file-button"><Upload size={17}/> Upload photo<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{pick(e.target.files?.[0]);e.target.value='';}}/></label>
 <label className="plain-link file-button">Use phone camera<input type="file" accept="image/*" capture="user" onChange={e=>{pick(e.target.files?.[0]);e.target.value='';}}/></label>
 {source&&<button type="button" className="plain-link" onClick={remove}><X size={17}/> Remove photo</button>}
 </>}
 </div>
 {original&&!camera&&<div className="crop-controls">
 <label>Filter<select value={filter} onChange={e=>setFilter(e.target.value)}>{Object.keys(filters).map(f=><option key={f}>{f}</option>)}</select></label>
 <label>Zoom<input type="range" min={1} max={2.7} step={.03} value={zoom} onChange={e=>setZoom(+e.target.value)}/></label>
 <label>Horizontal<input type="range" value={x} onChange={e=>setX(+e.target.value)}/></label>
 <label>Vertical<input type="range" value={y} onChange={e=>setY(+e.target.value)}/></label>
 <button type="button" className="plain-link" onClick={()=>{setZoom(1);setX(50);setY(50);setFilter('Original');}}><RotateCcw size={15}/> Reset framing</button>
 </div>}
 <p className="fine">Adding a photo gives Bhuvi and your location captain permission to use it for your crew pass and private coordination. You can remove it with your private link.</p>
 {photo&&<label className="checkbox"><input type="checkbox" checked={share} onChange={e=>setShare(e.target.checked)}/> Include my photo on the shareable story card</label>}
 </div>;
}
