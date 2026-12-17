import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import sharp, {type OverlayOptions} from 'sharp';
import QRCode from 'qrcode';
import {crewSeed,engravingPaths} from './engraving';
import {loadLettering} from './lettering';
import {primaryBooking,slotLabel,type Crew} from './domain';
import {attendanceToken,hash} from './security';
import {bucket,download,filePath,put,supabase} from './db';

export const variants=['pass','story'] as const;
export type Variant=typeof variants[number];
const ink='#241a16',cream='#fff3dc',page='#f9dfb7',kraft='#e5a45f',brick='#b5392a';
export const boxGraphic='<g stroke="#292821" stroke-width="8" stroke-linejoin="round"><path fill="#d5a46b" d="M19 66l101-30 106 30-15 128-89 26-92-26z"/><path fill="#fff3d9" d="M19 66l101-30 106 30-104 30z"/><path fill="#c43d30" d="M99 42l101 33-24 8-104-34z"/><path fill="none" d="M122 96v124"/><path d="M65 126v7m28 1v7m-27 17q12 20 25 4" stroke-linecap="round" fill="none"/></g>';
const art=(name:string)=>readFile(join(process.cwd(),'public',name));
const heart='M0 -9C-5 -20 -24 -17 -22 -1C-21 11 -8 18 0 26C8 18 21 11 22 -1C24 -17 5 -20 0 -9Z';

const engraving=(seed:number,width:number,top:number,height:number,color:string)=>'<g fill="none" stroke="'+color+'" stroke-width="1.5" opacity=".2">'+engravingPaths(seed,width,top,height).map(d=>'<path d="'+d+'"/>').join('')+'</g>';
function rays(cx:number,cy:number,reach:number,color:string){
 let d='';
 for(let k=0;k<18;k++){
  const from=k*Math.PI/9,to=from+Math.PI/18;
  d+=`M${cx} ${cy}L${(cx+Math.cos(from)*reach).toFixed()} ${(cy+Math.sin(from)*reach).toFixed()}L${(cx+Math.cos(to)*reach).toFixed()} ${(cy+Math.sin(to)*reach).toFixed()}Z`;
 }
 return '<path fill="'+color+'" d="'+d+'"/>';
}
/* The seal the website covers with moving foil. Keep its place in step with .badge-foil in passport.css. */
function seal(cx:number,cy:number,radius:number){
 let edge='';
 for(let k=0;k<=72;k++){const turn=k/72*Math.PI*2,r=radius*(1+.045*Math.cos(turn*18));edge+=(k?'L':'M')+(cx+Math.cos(turn)*r).toFixed(1)+' '+(cy+Math.sin(turn)*r).toFixed(1);}
 return `<defs><linearGradient id="foil" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffe2a0"/><stop offset=".28" stop-color="#f6b7a5"/><stop offset=".5" stop-color="#c9d5f7"/><stop offset=".72" stop-color="#bfe6d3"/><stop offset="1" stop-color="#ffdf94"/></linearGradient></defs>
 <path d="${edge}Z" fill="url(#foil)"/><circle cx="${cx}" cy="${cy}" r="${radius*.8}" fill="none" stroke="${ink}" stroke-width="2.5" opacity=".65"/>
 <path transform="translate(${cx} ${cy-radius*.05}) scale(${radius/44})" d="${heart}" fill="${ink}" opacity=".8"/>`;
}
const layer=(width:number,height:number,body:string)=>Buffer.from(`<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">${body}</svg>`);

async function renderPass(crew:Crew,photo?:Buffer|null){
 const width=840,height=1176,write=await loadLettering();
 const booking=primaryBooking(crew.bookings);
 const color=booking?.color&&/^#[0-9a-f]{6}$/i.test(booking.color)?booking.color:'#2f4270';
 const live=booking&&!['cancelled','no_show'].includes(booking.status);
 const qr=live&&booking.start?await QRCode.toBuffer(attendanceToken(booking.id),{margin:2,width:232,color:{dark:ink,light:'#ffffff'}}):null;
 const room=qr?480:736;
 const back=layer(width,height,`<rect width="100%" height="100%" fill="${cream}"/><rect y="120" width="${width}" height="640" fill="${kraft}"/>
 ${photo?'':`<svg y="120" width="${width}" height="640">${rays(420,340,820,'#f3c184')}<g transform="translate(228 130) scale(1.56)">${boxGraphic}</g></svg>`}
 ${engraving(crewSeed(crew.number),width,800,390,color)}`);
 const front=layer(width,height,`<rect width="${width}" height="140" fill="${color}"/>
 <rect x="350" y="24" width="140" height="28" rx="14" fill="#1a120e" opacity=".85"/>
 ${write('The Village Crew',{face:'show',x:48,y:112,size:52,max:470,fill:cream})}
 ${write(crew.number,{x:792,y:110,size:46,max:250,fill:cream,align:'right'})}
 ${seal(728,220,60)}
 <path d="M0 712L840 676V832L0 852Z" fill="${color}"/><path d="M0 856L840 836" stroke="${ink}" stroke-width="8"/>
 <g transform="rotate(-2.2 420 770)">${write(crew.name,{face:'show',x:52,y:804,size:104,max:736,fill:cream})}</g>
 ${write(crew.designation,{x:52,y:928,size:48,max:room,fill:ink})}
 ${write(booking?.mission||'Village crew',{face:'text',x:52,y:984,size:40,max:room,fill:ink})}
 ${write(booking?.location||'',{face:'text',x:52,y:1034,size:40,max:room,fill:ink})}
 ${write(booking?slotLabel(booking.start,booking.end):'',{x:52,y:1084,size:40,max:room,fill:color})}
 <rect y="1124" width="${width}" height="52" fill="${color}"/>
 ${qr?`<rect x="546" y="878" width="250" height="226" rx="18" fill="#fff"/>`:''}`);
 const overlays:OverlayOptions[]=[];
 if(photo)overlays.push({input:await sharp(photo).resize(width,620,{fit:'cover'}).toBuffer(),left:0,top:140});
 overlays.push({input:front,left:0,top:0},{input:await art('linen.webp'),tile:true});
 if(qr)overlays.push({input:await sharp(qr).resize(218,218).toBuffer(),left:562,top:882});
 return sharp(back).composite(overlays).png().toBuffer();
}

async function renderStory(crew:Crew,photo?:Buffer|null){
 const width=1080,height=1920,write=await loadLettering();
 const crowd=await sharp(await art('moving-day.webp')).resize(width).toBuffer();
 const frame=layer(600,600,`<rect width="600" height="600" fill="#fffaf0"/><rect x="28" y="28" width="544" height="544" fill="${kraft}"/>${photo?'':`<svg x="28" y="28" width="544" height="544">${rays(272,272,420,'#f3c184')}<g transform="translate(82 82) scale(1.56)">${boxGraphic}</g></svg>`}`);
 const print=photo?await sharp(frame).composite([{input:await sharp(photo).resize(544,544,{fit:'cover'}).toBuffer(),left:28,top:28}]).png().toBuffer():await sharp(frame).png().toBuffer();
 const tilted=await sharp(print).resize(570).rotate(-4,{background:{r:0,g:0,b:0,alpha:0}}).toBuffer({resolveWithObject:true});
 const top=layer(width,height,`<path d="M0 996L1080 950V1136L0 1168Z" fill="${brick}"/>
 <g transform="rotate(-2.2 540 1060)">${write(crew.name,{face:'show',x:540,y:1064,size:118,max:940,fill:cream,align:'center'})}${write(crew.designation+' · '+crew.number,{x:540,y:1124,size:48,max:940,fill:cream,align:'center'})}</g>`);
 return sharp(layer(width,height,`<rect width="100%" height="100%" fill="${page}"/>
 ${write('I’m part of',{face:'show',x:540,y:200,size:160,max:960,fill:ink,align:'center'})}${write('the village.',{face:'show',x:540,y:360,size:160,max:960,fill:ink,align:'center'})}`))
  .composite([{input:crowd,left:0,top:1110,blend:'multiply'},{input:layer(tilted.info.width+80,tilted.info.height+80,`<defs><filter id="s" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="16"/></filter></defs><rect x="70" y="84" width="${tilted.info.width-60}" height="${tilted.info.height-70}" fill="#5b330f" opacity=".35" filter="url(#s)"/>`),left:Math.round(540-tilted.info.width/2)-40,top:374},
   {input:tilted.data,left:Math.round(540-tilted.info.width/2),top:400},{input:top,left:0,top:0},{input:await art('linen.webp'),tile:true}]).png().toBuffer();
}
export const renderCard=(crew:Crew,variant:Variant,photo?:Buffer|null)=>variant==='story'?renderStory(crew,photo):renderPass(crew,photo);

export async function prepareCard(crew:Crew,variant:Variant,bookingId?:string,refresh=false) {
 const source=variant==='pass'||crew.sharePhoto ? await filePath(crew.id) : null;
 const booking=variant==='pass'?primaryBooking(crew.bookings):null;
 const variantKey=bookingId?'pass:'+bookingId:variant;
 const path=crew.id+'/cards/'+variant+'-'+hash(JSON.stringify(['sign-painter-v3',variantKey,source,crew.name,crew.designation,booking])).slice(0,24)+'.png';
 if (supabase) {
  const {data}=await supabase.from('vh_crew_cards').select('path').eq('volunteer_id',crew.id).eq('variant',variantKey).maybeSingle();
  if (!refresh&&data?.path===path) {
   try {return {path,bytes:await download(path)};}catch{/* Render again if the stored object expired or is missing. */}
  }
  const bytes=await renderCard(crew,variant,source?await download(source):null);
  await put(path,bytes,'image/png');
  const stored=await supabase.rpc('village_card_commit',{p_id:crew.id,p_variant:variantKey,p_source:source,p_path:path});
  if (stored.error) throw stored.error;
  if (!stored.data) throw new Error('Crew profile changed during rendering.');
  return {path,bytes};
 }
 return {path,bytes:await renderCard(crew,variant,source?await download(source):null)};
}
/* The same picture at a fraction of the weight, for showing on a page. Downloads stay full-quality PNG. */
export const forScreen=(png:Buffer)=>sharp(png).webp({quality:84}).toBuffer();
export async function signedCard(path:string) {
 if (!supabase) return null;
 const {data,error}=await supabase.storage.from(bucket).createSignedUrl(path,60,{download:path.includes('/story-')?'village-story.png':'village-crew-pass.png'});
 if(error) throw error;
 return data.signedUrl;
}
