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
  if(file==='202612160012_new_dates.sql'){
   await run("insert into vh_scheduling_blocks(location_id,start_at,capacity,open) values('a','2026-12-18 09:00+05:30',2,false)");
  }
  const sql=await readFile('supabase/migrations/'+file,'utf8');
  if(database instanceof PGlite)await database.exec(sql);else await database.query(sql);
 }
 await run('insert into vh_admins values($1)',[admin]);
 await run("insert into vh_location_captains values($1,'a'),($2,'b')",[captain,foreignCaptain]);
 await run("insert into vh_scheduling_blocks(location_id,start_at) select id,stamp from vh_locations cross join generate_series($1::timestamptz,$2::timestamptz,interval '30 minutes') stamp where not remote on conflict do nothing",[future(0),future(70)]);
});
after(async()=>{if(database instanceof PGlite)await database.close();else await database.end();});

test('all application tables use vh_ and existing reservations survive the rename',async()=>{
 const {rows}=await run("select tablename from pg_tables where schemaname='public'");
 assert.equal(rows.length,28);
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

test('Aftermove credits lasting stars, awards streaks, and issues one permanent ticket',async()=>{
 const {crew,key}=await reserve([flex]);
 const secondAdmin=randomUUID();
 await run('insert into vh_admins values($1)',[secondAdmin]);
 await assert.rejects(run('select village_aftermove_admin($1,$2,$3::jsonb)',[secondAdmin,'publish','{}']),/super-admin access is required/);
 await run('insert into vh_aftermove_super_admins values($1)',[admin]);
 const claimed=(await run('select village_aftermove_admin($1,$2,$3::jsonb) as data',[admin,'read','{}'])).rows[0].data;
 assert.equal(claimed.canConfigure,true);
 assert.equal(claimed.superAdminConfigured,true);
 await assert.rejects(run('select village_aftermove_admin($1,$2,$3::jsonb)',[secondAdmin,'publish','{}']),/super-admin access is required/);
 const defaults=(await run('select threshold,mission_stars,contribution_stars from vh_aftermove_settings')).rows[0];
 assert.deepEqual(defaults,{threshold:15,mission_stars:3,contribution_stars:3});
 const dates=['2026-01-01','2026-01-02','2026-01-04','2026-01-07','2026-01-10'];
 for(const date of dates){
  await run('select village_aftermove_admin($1,$2,$3::jsonb)',[admin,'contribution',JSON.stringify({
   member:crew.id,date,label:'Remote packing coordination',request:randomUUID()
  })]);
 }
 let passport=(await run('select village_aftermove_passport($1) as data',[key])).rows[0].data;
 assert.equal(passport.stars,17);
 assert.equal(passport.bestStreak,2);
 assert.equal(passport.remaining,0);
 assert.equal(passport.ticket.opened,false);
 await assert.rejects(run("select village_aftermove_participant($1,'rsvp','going')",[key]),/RSVPs open when Bhuvi announces/);
 passport=(await run("select village_aftermove_participant($1,'open') as data",[key])).rows[0].data;
 assert.equal(passport.ticket.opened,true);
 const number=passport.ticket.number;
 await run('update vh_aftermove_settings set threshold=100');
 passport=(await run('select village_aftermove_passport($1) as data',[key])).rows[0].data;
 assert.equal(passport.stars,17);
 assert.equal(passport.ticket.number,number);
 assert.equal(passport.ticket.opened,true);
 await run('select village_aftermove_admin($1,$2,$3::jsonb)',[admin,'invite',JSON.stringify({member:crew.id})]);
 passport=(await run('select village_aftermove_passport($1) as data',[key])).rows[0].data;
 assert.equal(passport.ticket.number,number);
 await run('update vh_aftermove_settings set threshold=15');
});

test('completed missions award a configurable milestone bonus once',async()=>{
 await run('update vh_aftermove_settings set milestone_target=2,milestone_stars=4');
 const {crew,key}=await reserve([flex,slot(first,65)]);
 await run("update vh_bookings set status='completed' where volunteer_id=$1",[crew.id]);
 const passport=(await run('select village_aftermove_passport($1) as data',[key])).rows[0].data;
 assert.equal(passport.missions,2);
 assert.equal(passport.stars,10);
 assert.equal((await run("select count(*)::int as total from vh_aftermove_stars where volunteer_id=$1 and source='milestone'",[crew.id])).rows[0].total,1);
 await run('update vh_aftermove_settings set milestone_target=3,milestone_stars=3');
});

test('every half hour of 18 to 21 December is open, old dates are gone and capacity overrides survive',async()=>{
 const {rows}=await run(`select l.id,
  count(*) filter(where local_start::date='2026-12-18' and s.open)::int as friday,
  count(*) filter(where local_start::date='2026-12-19' and s.open)::int as saturday,
  count(*) filter(where local_start::date='2026-12-20' and s.open)::int as sunday,
  count(*) filter(where local_start::date='2026-12-21' and s.open)::int as monday,
  count(*) filter(where local_start::date<'2026-12-15')::int as old
  from vh_locations l left join vh_scheduling_blocks s on l.id=s.location_id
  cross join lateral (select s.start_at at time zone 'Asia/Kolkata' as local_start) clock
  group by l.id order by l.id`);
 assert.deepEqual(rows,[
  ...['a','b','c','d'].map(id=>({id,friday:48,saturday:48,sunday:48,monday:48,old:0}))
 ]);
 const restored=(await run("select capacity,open from vh_scheduling_blocks where location_id='a' and start_at='2026-12-18 09:00+05:30'")).rows[0];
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

test('erasing a crew member leaves nothing behind and spares everyone else',async()=>{
 const keep=(await reserve([flex,slot(second,40)])).crew;
 const {crew:gone,key}=await reserve([flex,slot(first,42,2)],{enabled:true});
 const timed=gone.bookings.find(b=>b.start)!,loose=gone.bookings.find(b=>!b.start)!;
 const photo=gone.id+'/photos/face.jpg',card=gone.id+'/cards/pass-1.png';
 assert.equal((await run('select village_photo_commit($1,$2,true) as ok',[gone.id,photo])).rows[0].ok,true);
 await run('insert into vh_crew_cards values($1,$2,$3)',[gone.id,'pass',card]);
 await action(captain,{action:'check_in',booking:timed.id});
 await action(captain,{action:'complete',booking:timed.id});
 await run("update vh_whatsapp_messages set provider_id='wamid.erase' where booking_id=$1",[loose.id]);
 await run("insert into vh_whatsapp_webhook_events(event_key,provider_id,status) values('erase-event','wamid.erase','sent')");
 await run("insert into vh_calendar_sync values($1,'desk@group.calendar.google.com','event123',true)",[timed.id]);
 await run("insert into vh_guestbook(volunteer_id,message,public_consent) values($1,'Hello',true)",[gone.id]);
 await run("insert into vh_aftermove_tickets(volunteer_id,issued_via,reward) values($1,'manual','Dinner') on conflict do nothing",[gone.id]);
 await run('insert into vh_aftermove_referrals(referred_id,referrer_id) values($1,$2)',[keep.id,gone.id]);
 assert.ok(Number((await run('select count(*) n from vh_aftermove_stars where volunteer_id=$1',[gone.id])).rows[0].n)>0);

 await assert.rejects(run('select village_erase_crew($1,$2)',[captain,gone.id]),/admin access/);
 const result=(await run('select village_erase_crew($1,$2) as r',[admin,gone.id])).rows[0].r;
 assert.equal(result.number,gone.number);
 assert.equal(result.bookings,2);
 assert.deepEqual([...result.files].sort(),[card,photo].sort());
 assert.equal((await run('select village_crew($1) as crew',[key])).rows[0].crew,null);
 await assert.rejects(run('select village_erase_crew($1,$2)',[admin,gone.id]),/already been deleted/);

 // Look for their ids in every column of every table, rather than trusting a list of tables.
 const {rows:columns}=await run("select table_name,column_name from information_schema.columns where table_schema='public'");
 for(const id of [gone.id,timed.id,loose.id])for(const {table_name:table,column_name:column} of columns){
  const hits=(await run(`select "${column}"::text as value from "${table}" where "${column}"::text like '%'||$1||'%'`,[id])).rows;
  // Only the activity log and the pending file removals may still mention the random id.
  if(table==='vh_audit_logs'||table==='vh_integration_outbox'&&hits.every(row=>[card,photo].includes(String(row.value))))continue;
  assert.deepEqual(hits,[],table+'.'+column+' still holds '+id);
 }
 assert.equal((await run("select count(*)::int n from vh_integration_outbox where kind='calendar' and subject='erase|desk@group.calendar.google.com|event123'")).rows[0].n,1);
 const spared=(await run('select village_crew(null,$1) as crew',[keep.id])).rows[0].crew;
 assert.equal(spared.bookings.length,2);
});

test('joining twice is recognised by number and name, but a shared phone is not',async()=>{
 const phone='+919990001234',{req}=await reserve([flex],{phone});
 const joined=async(name:string,number=phone,request:string=randomUUID())=>(await run('select village_already_joined($1,$2,$3) as j',[number,name,request])).rows[0].j;
 assert.equal(await joined('test  CREW.'),true);
 assert.equal(await joined('Test'),true);
 assert.equal(await joined('Someone Else'),false);
 assert.equal(await joined('Test Crew','+919990009999'),false);
 assert.equal(await joined('Test Crew',phone,req),false);// The same request retried after a lost connection.
});

test('Aftermove verifies referrals, classifies draft details, and enforces capacity and one-time entry',async()=>{
 const hq=async(actor:string,action:string,body:Record<string,unknown>={})=>
  (await run('select village_aftermove_admin($1,$2,$3::jsonb) as data',[actor,action,JSON.stringify(body)])).rows[0].data;
 const passport=async(key:string)=>(await run('select village_aftermove_passport($1) as data',[key])).rows[0].data;
 const inviterPhone='+91999'+phoneSeed++;
 const {crew:inviter,key:inviterKey}=await reserve([flex],{phone:inviterPhone});
 const guestKey=randomUUID(),request=randomUUID();
 const guestPhone='+91999'+phoneSeed++;
 const guestBody={name:'Referred Crew',phone:guestPhone,designation:'Remote Crew',bookings:[flex]};
 const join=async(key:string,requestId:string,phone:string)=>(await run(
  'select village_reserve_with_referral($1,$2,$3,$4,false,false,$5) as crew',
  [key,requestId,requestId,JSON.stringify({...guestBody,phone}),inviter.number]
 )).rows[0].crew as Crew;
 const guest=await join(guestKey,request,guestPhone);
 assert.equal((await join(guestKey,request,guestPhone)).id,guest.id);
 const self=await join(randomUUID(),randomUUID(),inviterPhone);
 const staffId=randomUUID();
 await run('insert into vh_admins values($1)',[staffId]);
 await assert.rejects(hq(staffId,'invite',{member:guest.id}),/super-admin access/);
 await assert.rejects(hq(admin,'verify_referral',{member:guest.id}),/Verify a contribution/);
 await assert.rejects(hq(admin,'verify_referral',{member:self.id}),/no eligible referral/);
 const contribution={member:guest.id,date:'2026-01-01',label:'Sorted donated books remotely',request:randomUUID()};
 await hq(staffId,'contribution',contribution);
 await hq(staffId,'contribution',contribution);
 assert.equal((await passport(guestKey)).stars,3);
 await hq(staffId,'verify_referral',{member:guest.id});
 await hq(staffId,'verify_referral',{member:guest.id});
 const referred=await passport(inviterKey);
 assert.equal(referred.verifiedReferrals,1);
 assert.equal(referred.stars,2);
 assert.equal(referred.teasers[0].text,null);

 const settings={threshold:15,missionStars:3,contributionStars:3,referralStars:2,milestoneTarget:3,milestoneStars:3,
  streakTarget:2,streakStars:2,reward:'Test reward',capacity:1,budget:1200,venue:'Draft venue fixture',startsAt:future(80),
  teasers:[{at:2,text:'Unlocked teaser fixture'}]};
 await hq(admin,'settings',settings);
 assert.equal((await passport(inviterKey)).teasers[0].text,'Unlocked teaser fixture');
 const desk=await hq(staffId,'read');
 assert.equal(desk.settings.venue,null);
 assert.equal(desk.settings.starts_at,null);
 assert.equal(desk.settings.budget_inr,null);
 await hq(admin,'invite',{member:inviter.id});
 await hq(admin,'invite',{member:guest.id});
 const admission=(await passport(guestKey)).ticket.id;
 assert.equal((await passport(guestKey)).event,null);
 await assert.rejects(hq(admin,'publish'),/every active moving mission complete/);
 await assert.rejects(hq(staffId,'admit',{ticket:admission}),/after the party is announced/);
 await run('update vh_missions set completed=true');
 assert.equal((await passport(guestKey)).event,null);
 await hq(admin,'publish');
 assert.equal((await passport(guestKey)).event.venue,settings.venue);
 const rsvp=(key:string)=>run("select village_aftermove_participant($1,'rsvp','going')",[key]);
 const attempts=await Promise.allSettled([rsvp(guestKey),rsvp(inviterKey)]);
 assert.equal(attempts.filter(result=>result.status==='fulfilled').length,1);
 const accepted=(await passport(guestKey)).ticket.rsvp==='going'?guestKey:inviterKey;
 const waiting=accepted===guestKey?inviterKey:guestKey;
 assert.equal((await passport(waiting)).event.full,true);
 await assert.rejects(hq(staffId,'admit',{ticket:(await passport(waiting)).ticket.id}),/no confirmed RSVP/);
 const ticket=(await passport(accepted)).ticket.id;
 await hq(staffId,'admit',{ticket});
 assert.equal((await passport(accepted)).ticket.used,true);
 await assert.rejects(hq(staffId,'admit',{ticket}),/already been used/);
 await hq(admin,'settings',{...settings,venue:'Changed draft venue'});
 assert.equal((await passport(accepted)).event,null);
});

test('Supabase-shaped roles have separate table and RPC privileges',async t=>{
 const roles=(await run("select count(*)::int as total from pg_roles where rolname in ('anon','authenticated','service_role')")).rows[0].total;
 if(roles!==3){t.skip('Run against the disposable PostgreSQL instance with the Supabase-shaped roles.');return;}
 const {rows}=await run(`select
  has_table_privilege('anon','vh_volunteers','select') as anon_table,
  has_function_privilege('authenticated','village_crew(text,uuid)','execute') as auth_crew,
  has_function_privilege('service_role','village_reserve(text,uuid,text,jsonb,boolean,boolean)','execute') as service_rpc,
  has_sequence_privilege('service_role','village_crew_number','usage') as service_sequence,
  has_table_privilege('anon','vh_aftermove_tickets','select') as anon_tickets,
  has_function_privilege('authenticated','village_aftermove_admin(uuid,text,jsonb)','execute') as auth_desk,
  has_function_privilege('service_role','village_aftermove_admin(uuid,text,jsonb)','execute') as service_desk,
  has_table_privilege('service_role','vh_aftermove_stars','update') as mutable_stars`);
 assert.deepEqual(rows[0],{anon_table:false,auth_crew:false,service_rpc:true,service_sequence:true,
  anon_tickets:false,auth_desk:false,service_desk:true,mutable_stars:false});
});
