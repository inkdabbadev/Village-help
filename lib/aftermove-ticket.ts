import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import sharp,{type OverlayOptions} from 'sharp';
import QRCode from 'qrcode';
import type {GoldenTicket} from './aftermove';
import {aftermoveAdmissionCode} from './aftermove-server';
import {loadLettering,type Face} from './lettering';

export async function renderGoldenTicket(ticket:GoldenTicket,share=false){
 const write=await loadLettering();
 const line=(text:string,x:number,y:number,size:number,max:number,fill='#f8e5a0',face:Face='bold')=>write(text,{face,x,y,size,max,fill});
 const rsvp=ticket.rsvp==='going'?'RSVP: going':ticket.rsvp==='declined'?'RSVP: declined':'RSVP: pending';
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1200" viewBox="0 0 900 1200">
 <rect width="900" height="1200" fill="#15111a"/>
 <rect x="21" y="21" width="858" height="1158" rx="11" fill="none" stroke="#d9ad58" stroke-width="2"/>
 <rect x="32" y="32" width="836" height="1136" rx="8" fill="none" stroke="#d9ad58" stroke-width="1"/>
 <circle cx="450" cy="182" r="90" fill="#211b27" stroke="#d9ad58" stroke-width="2"/>
 <path d="M450 106v152m-76-76h152m-130-48q54 26 108 0m-108 96q54-26 108 0m-54-124c-54 36-54 113 0 152m0-152c54 36 54 113 0 152" fill="none" stroke="#d9ad58" stroke-width="2"/>
 <path d="m295 105 10 23 23 10-23 10-10 23-10-23-23-10 23-10zm310 62 7 17 17 7-17 7-7 17-7-17-17-7 17-7z" fill="#fbdb85"/>
 ${line('The Great Bhuvi Move',90,82,36,720,'#dfb96c')}
 ${line('The Aftermove',90,392,124,720,'#f8e5a0','show')}
 ${line('You’re on the list.',90,480,64,720,'#dfb96c')}
 ${line(ticket.name,90,585,80,720,'#f8e5a0','show')}
 ${line(ticket.number+' · '+ticket.crew,90,655,45,720)}
 <path d="M23 703H877" stroke="#d9ad58" stroke-width="2" stroke-dasharray="12 10"/>
 <circle cx="21" cy="703" r="13" fill="#15111a" stroke="#d9ad58"/>
 <circle cx="879" cy="703" r="13" fill="#15111a" stroke="#d9ad58"/>
 ${share?line('A village keepsake',90,884,81,720,'#dfb96c')+line('For the friends who showed up',90,973,51,720):`
 <rect x="575" y="767" width="239" height="239" rx="8" fill="#f8e5a0"/>
 ${line(ticket.reward,90,781,38,455,'#dfb96c')}
 ${line('Golden admission',90,846,52,455)}
 ${line(rsvp,90,920,42,455,'#dfb96c')}
 ${line(ticket.used?'Checked in':'Present at the door',90,988,39,455,'#dfb96c')}
 `}
 ${line(share?'The Village Crew':'Keep this code private',90,1110,37,720,'#dfb96c')}
 </svg>`;
 const layers:OverlayOptions[]=[{input:await readFile(join(process.cwd(),'public/linen.webp')),tile:true}];
 if(!share){
  const qr=await QRCode.toBuffer(aftermoveAdmissionCode(ticket.id),{width:224,margin:3,color:{dark:'#15111a',light:'#f8e5a0'}});
  layers.push({input:qr,left:582,top:774});
 }
 return sharp(Buffer.from(svg)).composite(layers).png().toBuffer();
}
