import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {after,before,test} from 'node:test';
import sharp from 'sharp';
import {fakeCloud,settings} from './support/fake-cloud';
import {slotLabel,type Crew} from '../lib/domain';

Object.assign(process.env,settings);
const realFetch=globalThis.fetch;
let cloud:Awaited<ReturnType<typeof fakeCloud>>;
let lib:typeof import('../lib/providers')&typeof import('../lib/security')&typeof import('../lib/crew');
let seed=9876500000;
before(async()=>{
 cloud=await fakeCloud();
 await cloud.db.query("insert into vh_scheduling_blocks(location_id,start_at) select id,stamp from vh_locations cross join generate_series($1::timestamptz,$2::timestamptz,interval '30 minutes') stamp where not remote on conflict do nothing",[at(0),at(60)]);
 globalThis.fetch=async(input,init)=>{const response=await cloud.fetch(input,init);if(!response)throw new Error('Unexpected request to '+String(input));return response;};
 lib={...await import('../lib/providers'),...await import('../lib/security'),...await import('../lib/crew')};
});
after(async()=>{globalThis.fetch=realFetch;await cloud.db.close();});

const anchor=Math.ceil((Date.now()+4*86400000)/1800000)*1800000;
const at=(n:number)=>new Date(anchor+n*1800000).toISOString();
const slot=(mission:string,n:number)=>({mission,start:at(n),end:at(n+2)});
const flex={mission:'04-remote',start:null,end:null};
async function join(bookings:unknown[],options:{consent?:boolean;photo?:boolean;token?:string}={}){
 const id=randomUUID(),token=options.token||lib.managementToken(id),phone='+91'+seed++;
 const body={name:'Asha Menon',phone,designation:'Box Engineer',consent:options.consent??false,photoPending:options.photo??false,bookings};
 const {rows}=await cloud.db.query<{crew:Crew}>('select village_reserve($1,$2,$3,$4,$5,true) as crew',[lib.hash(token),id,id,body,Boolean(options.token)]);
 return {crew:rows[0].crew,token,phone};
}
const statuses=async(id:string)=>(await cloud.db.query<{status:string}>('select w.status from vh_whatsapp_messages w join vh_bookings b on b.id=w.booking_id where b.volunteer_id=$1 order by 1',[id])).rows.map(r=>r.status);
const sentTo=(phone:string)=>cloud.sent.filter(message=>message.chatId===phone.slice(1)+'@c.us');
async function addPhoto(id:string,name='face'){
 const path=id+'/photos/'+name+'.jpg';
 cloud.files.set(path,await sharp({create:{width:600,height:600,channels:3,background:'#12a05c'}}).jpeg().toBuffer());
 await cloud.db.query('select village_photo_commit($1,$2,true)',[id,path]);
}
async function showsPortrait(image:Buffer){
 const {data,info}=await sharp(image).removeAlpha().raw().toBuffer({resolveWithObject:true});
 let portrait=0;
 for(let i=0;i<data.length;i+=info.channels)if(data[i]<80&&data[i+1]>120&&data[i+2]<130)portrait++;
 return portrait/(info.width*info.height)>.02;
}

test('joining sends one ID card to that number, without ticking any box',async()=>{
 const {crew,token,phone}=await join([slot('01-boxes',4),slot('01-boxes',0),flex]);
 await lib.sendCards();
 const [message,...more]=sentTo(phone);
 assert.equal(more.length,0);
 assert.equal(message.operation,'sendFileByUpload');
 assert.equal(message.name,crew.number+'-crew-card.png');
 const image=await sharp(message.image).metadata();
 assert.equal(image.format,'png');
 assert.ok(image.width!>800);
 assert.ok(message.image!.length<5*1024*1024);
 for(const part of ['Hi Asha Menon!',crew.number,'https://village.example/manage/'+token])assert.ok(message.caption.includes(part),part);
 assert.equal(message.caption.split('\n').filter(line=>line.startsWith('• ')).length,3);
 assert.ok(message.caption.indexOf(slotLabel(at(0),at(2)))<message.caption.indexOf(slotLabel(at(4),at(6))));
 assert.deepEqual(await statuses(crew.id),['accepted','on_card','on_card']);
 await lib.sendCards();
 assert.equal(sentTo(phone).length,1);
});

test('the longest possible sign-up still fits a WhatsApp caption',async()=>{
 const {phone}=await join(Array.from({length:12},(_,n)=>slot('01-boxes',n*4)));
 await lib.sendCards();
 const {caption}=sentTo(phone)[0];
 assert.match(caption,/and 6 more in your Passport/);
 assert.ok(caption.length<=1024,'caption is '+caption.length);
});

test('a card waits for the portrait and then goes out with it',async()=>{
 const {crew,phone}=await join([slot('05-kitchen',0)],{photo:true});
 await lib.sendCards();
 assert.equal(sentTo(phone).length,0);
 await addPhoto(crew.id);
 await lib.sendCards();
 assert.equal(sentTo(phone).length,1);
 assert.ok(await showsPortrait(sentTo(phone)[0].image!));
});

test('a portrait that arrives after the card sends it once more, with the portrait',async()=>{
 const {crew,phone}=await join([slot('05-kitchen',4),flex]);
 await lib.sendCards();
 assert.equal(await showsPortrait(sentTo(phone)[0].image!),false);
 await addPhoto(crew.id);
 await lib.sendCards();
 assert.equal(sentTo(phone).length,2);
 assert.ok(await showsPortrait(sentTo(phone)[1].image!));
 await addPhoto(crew.id,'another');
 await cloud.db.query("select village_privacy('volunteer',$1,'photo',null)",[crew.id]);
 await addPhoto(crew.id,'third');
 await lib.sendCards();
 assert.equal(sentTo(phone).length,2);
 assert.deepEqual(await statuses(crew.id),['accepted','on_card']);
});

test('a portrait saved while the card is being sent is not missed',async()=>{
 const {crew,phone}=await join([flex]);
 const usual=globalThis.fetch;
 globalThis.fetch=async(input,init)=>{
  if(String(input).includes('sendFileByUpload')&&!sentTo(phone).length)await addPhoto(crew.id);
  return usual(input,init);
 };
 try{await lib.sendCards();}finally{globalThis.fetch=usual;}
 assert.equal(sentTo(phone).length,2);
 assert.ok(await showsPortrait(sentTo(phone)[1].image!));
 assert.deepEqual(await statuses(crew.id),['accepted']);
});

test('a late portrait sends nothing to someone who turned WhatsApp off',async()=>{
 const {crew,phone}=await join([flex]);
 await lib.sendCards();
 await cloud.db.query("select village_privacy('volunteer',$1,'consent',false)",[crew.id]);
 await addPhoto(crew.id);
 await lib.sendCards();
 assert.equal(sentTo(phone).length,1);
});

test('turning WhatsApp off or being deleted before it sends stops the card',async()=>{
 const off=await join([flex]),gone=await join([flex]);
 await cloud.db.query("select village_privacy('volunteer',$1,'consent',false)",[off.crew.id]);
 const admin=randomUUID();
 await cloud.db.query('insert into vh_admins values($1)',[admin]);
 await cloud.db.query('select village_erase_crew($1,$2)',[admin,gone.crew.id]);
 await lib.sendCards();
 assert.equal(sentTo(off.phone).length+sentTo(gone.phone).length,0);
 await assert.rejects(cloud.db.query('select village_staff_action($1,$2)',[admin,{action:'notify',booking:off.crew.bookings[0].id,notification:'booking'}]),/requires consent/);
});

test('later bookings and reminders still need the optional tick',async()=>{
 const quiet=await join([flex]),keen=await join([flex],{consent:true});
 await lib.sendCards();
 const admin=randomUUID();
 await cloud.db.query('insert into vh_admins values($1)',[admin]);
 await join([slot('06-wardrobe',0),slot('06-wardrobe',4)],{token:quiet.token});
 await join([slot('06-wardrobe',0),slot('06-wardrobe',4)],{token:keen.token});
 await lib.sendCards();
 assert.equal(sentTo(quiet.phone).length,1);
 assert.equal(sentTo(keen.phone).length,2);
 assert.deepEqual(await statuses(quiet.crew.id),['accepted','awaiting_consent','awaiting_consent']);
 await assert.rejects(cloud.db.query('select village_staff_action($1,$2)',[admin,{action:'notify',booking:quiet.crew.bookings[0].id,notification:'instructions'}]),/requires consent/);
});

test('a refused card is marked failed and an admin can send it again',async()=>{
 cloud.provider.status=401;
 const {crew,phone}=await join([flex]);
 await lib.sendCards();
 cloud.provider.status=200;
 assert.deepEqual(await statuses(crew.id),['failed']);
 await lib.sendCards();
 assert.equal(sentTo(phone).length,0);
 const admin=randomUUID();
 await cloud.db.query('insert into vh_admins values($1)',[admin]);
 await cloud.db.query('select village_staff_action($1,$2)',[admin,{action:'notify',booking:crew.bookings[0].id,notification:'booking'}]);
 await lib.sendCards();
 assert.equal(sentTo(phone).length,1);
});

test('an unclear answer from WhatsApp is never sent twice',async()=>{
 cloud.provider.status=502;
 const {crew,phone}=await join([flex]);
 await lib.sendCards();
 cloud.provider.status=200;
 await lib.sendCards();
 assert.deepEqual(await statuses(crew.id),['uncertain']);
 assert.equal(sentTo(phone).length,0);
});
