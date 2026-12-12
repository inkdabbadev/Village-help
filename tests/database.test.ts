import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readdir,readFile} from 'node:fs/promises';
import {after,before,test} from 'node:test';
import {PGlite} from '@electric-sql/pglite';
import {Pool} from 'pg';
import type {Crew} from '../lib/domain';

const pg=process.env.TEST_DATABASE_URL;
const database=pg?new Pool({connectionString:pg,max:8}):new PGlite();
const run=(sql:string,params:unknown[]=[])=>database instanceof PGlite
 ?database.query<Record<string,unknown>>(sql,params):database.query(sql,params);
const anchor=Math.ceil((Date.now()+4*86400000)/1800000)*1800000;
const future=(n:number)=>new Date(anchor+n*1800000).toISOString();
const admin=randomUUID(),captain=randomUUID(),foreignCaptain=randomUUID();
const first='01-boxes',second='05-kitchen',studio='02-cables';
let beforeRename:Awaited<ReturnType<typeof reserve>>;
let phoneSeed=1000000;
const slot=(mission:string,n:number,count=1)=>({mission,start:future(n),end:future(n+count)});
const flex={mission:'04-remote',start:null,end:null};
async function reserve(bookings:unknown[],options:{key?:string;request?:string;returning?:boolean;enabled?:boolean;phone?:string}={}){
 const key=options.key||randomUUID(),req=options.request||randomUUID();
 const payload={name:'Test Crew',phone:options.phone||'+91999'+phoneSeed++,designation:'Box Engineer',bookings,consent:options.enabled??false};
 const {rows}=await run('select village_reserve($1,$2,$3,$4,$5,$6) as crew',[key,req,req,JSON.stringify(payload),options.returning??false,options.enabled??false]);
 return {crew:rows[0].crew as Crew,key,req};
}
async function action(user:string,payload:Record<string,unknown>){return run('select village_staff_action($1,$2)',[user,JSON.stringify(payload)]);}
before(async()=>{
 for(const file of (await readdir('supabase/migrations')).filter(f=>f.endsWith('.sql')).sort()){
  if(file==='202612120007_prefix_tables.sql')beforeRename=await reserve([flex]);
  if(file==='202612120008_weekend_hours.sql'){
   await run("update vh_scheduling_blocks set capacity=2,open=false where location_id='a' and start_at='2026-12-12 09:00+05:30'");
  }
  const sql=await readFile('supabase/migrations/'+file,'utf8');
  if(database instanceof PGlite)await database.exec(sql);else await database.query(sql);
 }
 await run('insert into vh_admins values($1)',[admin]);
 await run("insert into vh_location_captains values($1,'a'),($2,'b')",[captain,foreignCaptain]);
 await run("insert into vh_scheduling_blocks(location_id,start_at) select id,stamp from vh_locations cross join generate_series($1::timestamptz,$2::timestamptz,interval '30 minutes') stamp where not remote",[future(0),future(70)]);
});
after(async()=>{if(database instanceof PGlite)await database.close();else await database.end();});

test('all application tables use vh_ and existing reservations survive the rename',async()=>{
 const {rows}=await run("select tablename from pg_tables where schemaname='public'");
 assert.equal(rows.length,23);
 assert.ok(rows.every(row=>String(row.tablename).startsWith('vh_')));
 const profile=(await run('select village_crew($1) as crew',[beforeRename.key])).rows[0].crew;
 assert.deepEqual(profile,beforeRename.crew);
});

test('public progress follows the task completion flag in Moving HQ',async()=>{
 const before=(await run('select village_story() as story')).rows[0].story.progress;
 await action(admin,{action:'mission',mission:'08-fuel',completed:true});
 const after=(await run('select village_story() as story')).rows[0].story.progress;
 assert.equal(after.total,before.total);
 assert.equal(after.completed,before.completed+1);
 await action(admin,{action:'mission',mission:'08-fuel',completed:false});
});

test('weekend hours cover each IST day and preserve capacity overrides and Monday hours',async()=>{
 const {rows}=await run(`select l.id,
  count(*) filter(where local_start::date='2026-12-12' and s.open)::int as saturday,
  count(*) filter(where local_start::date='2026-12-13' and s.open)::int as sunday,
  count(*) filter(where local_start::date='2026-12-14' and s.open)::int as monday
  from vh_locations l left join vh_scheduling_blocks s on l.id=s.location_id
  cross join lateral (select s.start_at at time zone 'Asia/Kolkata' as local_start) clock
  group by l.id order by l.id`);
 assert.deepEqual(rows,[
  ...['a','b','c'].map(id=>({id,saturday:48,sunday:48,monday:22})),
  {id:'d',saturday:0,sunday:0,monday:0},
 ]);
 const restored=(await run("select capacity,open from vh_scheduling_blocks where location_id='a' and start_at='2026-12-12 09:00+05:30'")).rows[0];
 assert.deepEqual(restored,{capacity:2,open:true});
});

test('concurrent last-slot requests preserve location capacity across two missions',async()=>{
 await action(admin,{action:'block',location:'a',start:future(0),capacity:1,open:true});
 const outcomes=await Promise.allSettled([reserve([slot(first,0)]),reserve([slot(second,0)])]);
 assert.equal(outcomes.filter(r=>r.status==='fulfilled').length,1);
 assert.equal(outcomes.filter(r=>r.status==='rejected').length,1);
 const catalogue=(await run('select village_catalogue() as data')).rows[0].data;
 assert.equal(catalogue.slots[first].find((s:{start:string})=>Date.parse(s.start)===Date.parse(future(0))).remaining,0);
});
test('mission capacity is independent of location capacity and cancellations release it',async()=>{
 await action(admin,{action:'mission',mission:second,capacity:1});
 const {crew}=await reserve([slot(second,3)]);
 await assert.rejects(reserve([slot(second,3)]),/just filled/);
 const different=await reserve([slot(first,3)]);
 assert.equal(different.crew.bookings.length,1);
 await assert.rejects(action(admin,{action:'capacity',location:'a',capacity:1}),/Existing bookings exceed/);
 await assert.rejects(action(admin,{action:'block',location:'a',start:future(3),capacity:null,open:false}),/displace existing/);
 await action(admin,{action:'cancel',booking:crew.bookings[0].id});
 assert.equal((await reserve([slot(second,3)])).crew.bookings[0].status,'confirmed');
});
test('overlap, unsafe travel and closed or elapsed blocks fail atomically',async()=>{
 const previous=(await run('select count(*)::int as total from vh_volunteers')).rows[0].total;
 await assert.rejects(reserve([slot(first,7,2),slot(second,8)]),/overlap/);
 assert.equal((await run('select count(*)::int as total from vh_volunteers')).rows[0].total,previous);
 await assert.rejects(reserve([slot(first,7),slot(studio,8)]),/travel/);
 await assert.rejects(reserve([{mission:first,start:future(-250),end:future(-249)}]),/future/);
 await action(admin,{action:'block',location:'a',start:future(11),capacity:null,open:false});
 await assert.rejects(reserve([slot(first,10,2)]),/closed/);
});
test('retry is idempotent and secure management adds bookings across locations and dates',async()=>{
 const request=randomUUID(),key=randomUUID(),phone='+919990001123';
 const firstRequest=await reserve([slot(first,15),slot(studio,64),flex],{key,request,phone});
 const again=await reserve([slot(first,15),slot(studio,64),flex],{key,request,phone});
 assert.equal(firstRequest.crew.id,again.crew.id);
 assert.equal(again.crew.bookings.length,3);
 await assert.rejects(reserve([slot(first,18)],{request,key:randomUUID(),phone}),/already submitted/);
 const updated=await reserve([slot(studio,28)],{key,returning:true,phone});
 assert.equal(updated.crew.bookings.length,4);
 await assert.rejects(reserve([flex],{key,returning:true,phone}),/already have flexible/);
 assert.equal((await run('select village_crew($1) as crew',[randomUUID()])).rows[0].crew,null);
});
test('captains cannot access another desk and check-in cannot be duplicated',async()=>{
 const {crew}=await reserve([slot(first,18)]);
 const booking=crew.bookings[0].id;
 const wrong=(await run('select village_staff($1,null,$2) as staff',[foreignCaptain,booking])).rows[0].staff;
 assert.equal(wrong.bookings.length,0);
 await assert.rejects(action(foreignCaptain,{action:'check_in',booking}),/another location|restricted/);
 await action(captain,{action:'check_in',booking});
 await assert.rejects(action(captain,{action:'check_in',booking}),/current booking status/);
 await action(captain,{action:'check_out',booking});
 await action(captain,{action:'complete',booking});
 const {rows}=await run('select check_in,check_out,captain from vh_attendance_records where booking_id=$1',[booking]);
 assert.ok(rows[0].check_in);assert.ok(rows[0].check_out);assert.equal(rows[0].captain,captain);
});
test('rescheduling releases capacity and photo removal and deletion queue private file cleanup',async()=>{
 const {crew,key}=await reserve([slot(first,20)]);
 const booking=crew.bookings[0].id;
 await action(admin,{action:'reschedule',booking,mission:studio,start:future(24),end:future(25)});
 const current=(await run('select village_crew($1) as crew',[key])).rows[0].crew;
 assert.equal(current.bookings[0].locationId,'b');
 const path=crew.id+'/photos/test.jpg';
 await run('select village_photo_commit($1,$2,true)',[crew.id,path]);
 await run("select village_privacy('volunteer',$1,'photo')",[crew.id]);
 assert.equal((await run('select count(*)::int as n from vh_volunteer_photos where volunteer_id=$1',[crew.id])).rows[0].n,0);
 assert.equal((await run("select state from vh_integration_outbox where kind='storage' and subject=$1",[path])).rows[0].state,'pending');
 await run("select village_privacy('volunteer',$1,'delete')",[crew.id]);
 assert.equal((await run('select village_crew($1) as crew',[key])).rows[0].crew,null);
});
test('provider failures back off and webhook replay does not regress status',async()=>{
 const {crew}=await reserve([slot(first,37)],{enabled:true});
 const id=crew.bookings[0].id;
 const claimed=(await run("select * from village_claim(array['sheets'])")).rows[0];
 await run('select village_finish($1,$2,$3,$4,$5,false)',[claimed.kind,claimed.subject,claimed.lease_id,claimed.revision,'Provider unavailable']);
 assert.equal((await run("select state from vh_integration_outbox where kind='sheets'")).rows[0].state,'pending');
 assert.equal((await run('select status from vh_bookings where id=$1',[id])).rows[0].status,'confirmed');
 const calendar=(await run("select * from village_claim(array['calendar'])")).rows[0];
 await run('select village_finish($1,$2,$3,$4,$5,false)',[calendar.kind,calendar.subject,calendar.lease_id,calendar.revision,'Provider unavailable']);
 await run('select village_webhook($1,$2,$3)',['delivered:1','wamid.fixture','delivered']);
 await run('select village_whatsapp_accept($1,$2)',[id,'wamid.fixture']);
 await run('select village_webhook($1,$2,$3)',['delivered:1','wamid.fixture','delivered']);
 await run('select village_webhook($1,$2,$3)',['sent:1','wamid.fixture','sent']);
 await action(admin,{action:'notify',booking:id,notification:'reminder'});
 await run('select village_whatsapp_accept($1,$2,$3)',[id,'wamid.reminder','reminder']);
 assert.equal((await run("select status from vh_whatsapp_messages where booking_id=$1 and template='reminder'",[id])).rows[0].status,'accepted');
 assert.equal((await run("select status from vh_whatsapp_messages where booking_id=$1 and template='booking'",[id])).rows[0].status,'delivered');
 assert.equal((await run("select count(*)::int as n from vh_whatsapp_webhook_events where provider_id='wamid.fixture'")).rows[0].n,2);
 const other=await reserve([slot(first,41)],{enabled:true});
 await run("select village_privacy('volunteer',$1,'consent',false)",[other.crew.id]);
 const allowed=(await run('select village_whatsapp_allowed($1) as allowed',[other.crew.bookings[0].id])).rows[0].allowed;
 assert.equal(allowed,false);
});

test('private location details stay out of the public catalogue and other desks',async()=>{
 await action(admin,{action:'location',location:'a',name:'Old House',locality:'Packing HQ',address:'Private test address',
  maps:'https://example.com/map',captain:'Test Captain',captainPhone:'+919999999999',instructions:'Meet outside',group:'',
  color:'#C43D30',icon:'home',active:true});
 await action(admin,{action:'hours',location:'a',start:future(66),end:future(69),capacity:4,open:true});
 const publicData=(await run('select village_catalogue() as data')).rows[0].data;
 assert.doesNotMatch(JSON.stringify(publicData),/Private test address|Meet outside|9999999999/);
 const {crew}=await reserve([slot(first,66)]);
 assert.equal(crew.bookings[0].address,'Private test address');
 const wrong=(await run('select village_staff($1,null,$2) as data',[foreignCaptain,crew.bookings[0].id])).rows[0].data;
 assert.doesNotMatch(JSON.stringify(wrong),/Private test address|Meet outside|9999999999/);
});

test('Supabase-shaped roles have separate table and RPC privileges',async t=>{
 const roles=(await run("select count(*)::int as total from pg_roles where rolname in ('anon','authenticated','service_role')")).rows[0].total;
 if(roles!==3){t.skip('Run against the disposable PostgreSQL instance with the Supabase-shaped roles.');return;}
 const {rows}=await run(`select
  has_table_privilege('anon','vh_volunteers','select') as anon_table,
  has_function_privilege('authenticated','village_crew(text,uuid)','execute') as auth_crew,
  has_function_privilege('service_role','village_reserve(text,uuid,text,jsonb,boolean,boolean)','execute') as service_rpc,
  has_sequence_privilege('service_role','village_crew_number','usage') as service_sequence`);
 assert.deepEqual(rows[0],{anon_table:false,auth_crew:false,service_rpc:true,service_sequence:true});
});
