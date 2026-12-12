import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {parse,type Font} from 'opentype.js';
import sharp, {type OverlayOptions} from 'sharp';
import QRCode from 'qrcode';
import {primaryBooking,slotLabel,type Crew} from './domain';
import {attendanceToken,hash} from './security';
import {bucket,download,filePath,put,supabase} from './db';

export const variants=['pass','story'] as const;
export type Variant=typeof variants[number];
let fontPromise:Promise<Font>|undefined;
const loadFont=()=>fontPromise ??= readFile(join(process.cwd(),'public/fonts/BarlowCondensed-ExtraBold.otf')).then(buf=>parse(Uint8Array.from(buf).buffer));
export const boxGraphic='<g stroke="#292821" stroke-width="8" stroke-linejoin="round"><path fill="#d5a46b" d="M19 66l101-30 106 30-15 128-89 26-92-26z"/><path fill="#fff3d9" d="M19 66l101-30 106 30-104 30z"/><path fill="#c43d30" d="M99 42l101 33-24 8-104-34z"/><path fill="none" d="M122 96v124"/><path d="M65 126v7m28 1v7m-27 17q12 20 25 4" stroke-linecap="round" fill="none"/></g>';
export async function renderCard(crew:Crew,variant:Variant,photo?:Buffer|null) {
 const isStory=variant==='story';
 const width=isStory?1080:840, height=isStory?1920:1176;
 const booking=primaryBooking(crew.bookings);
 const color=!isStory&&booking?.color&&/^#[0-9a-f]{6}$/i.test(booking.color)?booking.color:'#34486c';
 const font=await loadFont();
 const line=(text:string,x:number,y:number,size:number,max:number,fill='#292821')=>{
  const measured=font.getAdvanceWidth(text,size);
  const path=font.getPath(text,x,y,measured>max?size*max/measured:size);
  return '<path fill="'+fill+'" d="'+path.toPathData(1)+'"/>';
 };
 const photoSize=isStory?610:365;
 const px=isStory?235:58, py=isStory?435:353;
 const portrait=photo?await sharp(photo).resize(photoSize,photoSize,{fit:'cover'}).jpeg({quality:85}).toBuffer():null;
 const qr=!isStory && booking?.start && !['cancelled','no_show'].includes(booking.status)?await QRCode.toBuffer(attendanceToken(booking.id),{margin:3,width:156}):null;
 const base=`<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
 <rect width="100%" height="100%" fill="#f8efdd"/><rect x="18" y="18" width="${width-36}" height="${height-36}" rx="8" fill="none" stroke="#292821" stroke-width="4"/>
 <path d="M20 38Q20 20 38 20H${width-38}Q${width-20} 20 ${width-20} 38V315H20Z" fill="${color}"/>
 ${line("THE GREAT BHUVI MOVE '26",58,95,42,width-116,'#fff3d9')}
 <g transform="translate(${width-122} 35) scale(.28)">${boxGraphic}</g>
 ${line('THE VILLAGE CREW.',58,isStory?244:225,isStory?130:112,width-116,'#fff3d9')}
 ${line(crew.number,58,isStory?383:286,46,470,isStory?'#292821':'#fff3d9')}
 <rect x="${px}" y="${py}" width="${photoSize}" height="${photoSize}" fill="#e7bc83" stroke="#292821" stroke-width="4"/>
 ${portrait?'':`<g transform="translate(${px+photoSize*.13},${py+photoSize*.12}) scale(${photoSize/325})">${boxGraphic}</g>`}
 ${isStory ? line(crew.name,58,1190,135,width-116)+line(crew.designation,58,1289,68,width-116,color)+
 '<path d="M58 1370H1020" stroke="#292821" stroke-width="5" stroke-dasharray="13 10"/>'+
 line('I’M PART OF',58,1528,132,width-116,color)+line('THE VILLAGE.',58,1661,132,width-116,color)+
 line('IT TAKES A VILLAGE TO MOVE A BHUVI.',58,1830,55,width-116) :
 line('OFFICIAL HUMAN WHO',454,407,35,322)+line('SHOWED UP.',454,454,51,322,color)+
 line(booking?.mission || 'VILLAGE CREW',454,545,45,322)+line(booking?.location || '',454,597,38,322)+
 line(booking?slotLabel(booking.start,booking.end):'',454,654,34,322)+
 line(crew.name,58,836,95,724)+line(crew.designation,58,900,51,724,color)+
 '<path d="M58 941H782" stroke="#292821" stroke-width="4" stroke-dasharray="14 9"/>'+
 '<g transform="rotate(-12 711 1008)"><rect x="643" y="976" width="136" height="64" rx="3" fill="none" stroke="#c43d30" stroke-width="4"/>'+
 '<rect x="649" y="982" width="124" height="52" fill="none" stroke="#c43d30" stroke-width="1.5"/>'+
 line('VILLAGE',670,1007,26,90,'#c43d30')+line('CREW',687,1027,24,60,'#c43d30')+'</g>'+
 line('SMALL HELP. BIG LOVE.',58,1019,46,724)+line('OPEN YOUR PRIVATE LINK FOR YOUR FULL SCHEDULE',58,1088,32,724)}
 <circle cx="18" cy="${isStory?1370:941}" r="15" fill="#f8efdd" stroke="#292821" stroke-width="2"/>
 <circle cx="${width-18}" cy="${isStory?1370:941}" r="15" fill="#f8efdd" stroke="#292821" stroke-width="2"/>
 </svg>`;
 const overlays:OverlayOptions[]=[];
 if (portrait) overlays.push({input:portrait,left:px,top:py});
 if (qr) overlays.push({input:qr,left:602,top:698});
 return sharp(Buffer.from(base)).composite(overlays).png().toBuffer();
}

export async function prepareCard(crew:Crew,variant:Variant,bookingId?:string,refresh=false) {
 const source=variant==='pass'||crew.sharePhoto ? await filePath(crew.id) : null;
 const booking=variant==='pass'?primaryBooking(crew.bookings):null;
 const variantKey=bookingId?'pass:'+bookingId:variant;
 const path=crew.id+'/cards/'+variant+'-'+hash(JSON.stringify(['editorial-v1',variantKey,source,crew.name,crew.designation,booking])).slice(0,24)+'.png';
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
export async function signedCard(path:string) {
 if (!supabase) return null;
 const {data,error}=await supabase.storage.from(bucket).createSignedUrl(path,60,{download:path.includes('/story-')?'village-story.png':'village-crew-pass.png'});
 if(error) throw error;
 return data.signedUrl;
}
