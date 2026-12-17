import {bucket,supabase,rpc,remove} from './db';
import {cloudEnabled,getCrewById,templateName,whatsappEnabled} from './crew';
import {greenCardUpload,greenConfiguration,greenMessageId,greenProblem} from './green-api';
import {prepareCard} from './cards';
import {hash,managementToken} from './security';
import {dateKey,timeLabel,dayLabel,slotLabel,zone,type Crew} from './domain';
import {calendarReady,googleAuthConfigured,googleProblem,googleRequestHeaders,sheetsReady} from './google-auth';

type RawBooking={id:string;number:number;volunteer_id:string;mission_id:string;location_id:string;start_at:string|null;end_at:string|null;status:string;created_at:string;calendar_generation:number};
type RawVolunteer={id:string;number:number;name:string;phone:string;designation:string;active:boolean;deleted:boolean;created_at:string;token_hash:string};
type Job={kind:string;subject:string;revision:number;lease_id:string;attempts:number};
type Row=(string|number|boolean|null|undefined)[];
const env=process.env;
const client=()=>{if(!supabase)throw new Error('Supabase is required.');return supabase;};
const calendarKey=(id:string)=>{
 const slots:Record<string,string>={a:'OLD_HOUSE',b:'STUDIO',c:'NEW_HOUSE',d:'REMOTE'};
 return env['GOOGLE_CALENDAR_'+(slots[id]||id.toUpperCase().replace(/-/g,'_'))+'_ID'];
};
class ProviderError extends Error {
 constructor(message:string,public status=0,public terminal=false){super(message);}
}
async function googleFetch(url:string,options:RequestInit={}){
 const problem=googleProblem();
 if(problem)throw new ProviderError(problem,0,true);
 const headers=await googleRequestHeaders().catch(()=>{throw new ProviderError('Google refused the sign-in. Check the service account settings.');});
 const response=await fetch(url,{...options,cache:'no-store',headers:{Authorization:headers.get('authorization')||'','Content-Type':'application/json'},signal:AbortSignal.timeout(12000)});
 return response;
}
async function checked(response:Response,provider:string){
 if(!response.ok)throw new ProviderError(provider+' returned HTTP '+response.status+'. Verify configuration or retry.',response.status);
 return response.status===204 ? null : response.json();
}
async function all<T>(table:string,order='id'):Promise<T[]>{
 const items:T[]=[];
 for(let page=0;;page++){
  const {data,error}=await client().from(table).select('*').order(order).range(page*500,page*500+499);
  if(error)throw error;
  items.push(...data as T[]);
  if(data.length<500)return items;
 }
}
async function one<T>(table:string,column:string,value:string):Promise<T|null>{
 const {data,error}=await client().from(table).select('*').eq(column,value).maybeSingle();
 if(error)throw error;
 return data as T|null;
}
const by=<T>(rows:T[],key:(row:T)=>string)=>new Map(rows.map(r=>[key(r),r]));
const hrs=(a:string|null,b:string|null)=>a&&b?Math.round((Date.parse(b)-Date.parse(a))/36000)/100:0;
const crewNumber=(n:number)=>'VLG-'+String(n).padStart(4,'0');

async function mirrorSheets(){
 type A={booking_id:string;check_in:string;check_out:string;captain:string};
 type L={id:string;name:string;captain:string;captain_phone:string;capacity:number;active:boolean};
 type M={id:string;name:string;location_id:string;urgent:boolean;capacity:number;completed:boolean;notes:string};
 const [vs,bs,ls,ms,at,photos,cards,consent,cal,wa,blocks]=await Promise.all([
  all<RawVolunteer>('vh_volunteers'),all<RawBooking>('vh_bookings'),all<L>('vh_locations'),all<M>('vh_missions'),
  all<A>('vh_attendance_records','booking_id'),all<{volunteer_id:string;path:string}>('vh_volunteer_photos','volunteer_id'),
  all<{volunteer_id:string;variant:string;path:string}>('vh_crew_cards','volunteer_id'),
  all<{volunteer_id:string;enabled:boolean}>('vh_notification_consents','volunteer_id'),
  all<{booking_id:string;event_id:string;event_exists:boolean}>('vh_calendar_sync','booking_id'),all<{booking_id:string;status:string;template:string}>('vh_whatsapp_messages','booking_id'),
  all<{location_id:string;start_at:string;open:boolean}>('vh_scheduling_blocks','start_at')
 ]);
 const volunteer=by(vs.filter(v=>!v.deleted),v=>v.id),mission=by(ms,m=>m.id),location=by(ls,l=>l.id),attend=by(at,a=>a.booking_id);
 const p=by(photos,x=>x.volunteer_id),c=by(cards.filter(x=>x.variant==='pass'),x=>x.volunteer_id),n=by(consent,x=>x.volunteer_id);
 const g=by(cal.filter(x=>x.event_exists),x=>x.booking_id),w=by(wa.filter(x=>x.template==='booking'),x=>x.booking_id);
 const valid=bs.filter(b=>volunteer.has(b.volunteer_id));
 const active=valid.filter(b=>b.status==='confirmed'||b.status==='checked_in'||b.status==='checked_out');
 const booking=by(valid,b=>b.id);
 const tables:Record<string,Row[]>={
  'Crew Members':[['Crew ID','Registration timestamp','Name','WhatsApp number','Crew designation','Photo file reference','Private ID card reference','WhatsApp consent','Total active bookings','Total hours pledged','Attendance hours','Profile status'],
   ...[...volunteer.values()].sort((a,b)=>a.number-b.number).map(v=>{
    const jobs=valid.filter(b=>b.volunteer_id===v.id&&b.status!=='cancelled');
    return [crewNumber(v.number),v.created_at,v.name,v.phone,v.designation,p.get(v.id)?.path,c.get(v.id)?.path,n.get(v.id)?.enabled,
     active.filter(b=>b.volunteer_id===v.id).length,jobs.reduce((x,b)=>x+hrs(b.start_at,b.end_at),0),
     jobs.reduce((x,b)=>{const a=attend.get(b.id);return x+(a?hrs(a.check_in,a.check_out):0);},0),v.active?'Active':'Inactive'];
   })],
  'Bookings':[['Booking ID','Crew ID','Volunteer name','WhatsApp number','Location','Mission','Date','Start time','End time','Duration','Booking status','Booking timestamp','Calendar event ID','WhatsApp delivery status'],
   ...valid.sort((a,b)=>a.number-b.number).map(b=>{const v=volunteer.get(b.volunteer_id)!;return [b.id,crewNumber(v.number),v.name,v.phone,location.get(b.location_id)?.name,mission.get(b.mission_id)?.name,
    b.start_at?dateKey(b.start_at):null,b.start_at?timeLabel(b.start_at):null,b.end_at?timeLabel(b.end_at):null,hrs(b.start_at,b.end_at),b.status,b.created_at,g.get(b.id)?.event_id,w.get(b.id)?.status];})],
  'Locations':[['Location ID','Location name','Captain','Captain contact','Operating hours','Capacity','Active bookings','Status'],
   ...ls.map(l=>{
    const schedule=new Map<string,string[]>();
    for(const b of blocks.filter(b=>b.location_id===l.id&&b.open)){
     const day=dateKey(b.start_at);schedule.set(day,[...(schedule.get(day)||[]),b.start_at]);
    }
    return [l.id,l.name,l.captain,l.captain_phone,[...schedule].map(([day,times])=>day+': '+times.map(timeLabel).join(', ')).join(' | '),l.capacity,active.filter(b=>b.location_id===l.id).length,l.active?'Active':'Closed'];
   })],
  'Attendance':[['Booking ID','Crew ID','Volunteer name','Location','Scheduled start','Actual check-in','Actual checkout','Total contributed hours','Attendance status','Updated by'],
   ...at.filter(a=>booking.has(a.booking_id)).map(a=>{const b=booking.get(a.booking_id)!,v=volunteer.get(b.volunteer_id)!;
    return [b.id,crewNumber(v.number),v.name,location.get(b.location_id)?.name,b.start_at,a.check_in,a.check_out,hrs(a.check_in,a.check_out),b.status,a.captain];})],
  'Mission Tracker':[['Mission ID','Mission name','Location','Priority','Capacity','Volunteers assigned','Completion status','Captain','Notes'],
   ...ms.map(m=>[m.id,m.name,location.get(m.location_id)?.name,m.urgent?'Urgent':'Normal',m.capacity,
    new Set(active.filter(b=>b.mission_id===m.id).map(b=>b.volunteer_id)).size,m.completed?'Completed':'Open',location.get(m.location_id)?.captain,m.notes])]
 };
 const base='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(env.GOOGLE_SHEETS_SPREADSHEET_ID!);
 const sheetInfo=await checked(await googleFetch(base+'?fields=sheets(properties(sheetId,title,gridProperties))'),'Google Sheets') as {sheets:{properties:{sheetId:number;title:string;gridProperties:{rowCount:number;columnCount:number}}}[]};
 const requests:unknown[]=[];
 const used=new Set(sheetInfo.sheets.map(s=>s.properties.sheetId));
 for(const [title,rows] of Object.entries(tables)){
  const existing=sheetInfo.sheets.find(s=>s.properties.title===title)?.properties;
  let sid=existing?.sheetId??Math.floor(Math.random()*1e9)+1;
  while(!existing&&used.has(sid))sid++;
  used.add(sid);
  const height=Math.max(rows.length+10,existing?.gridProperties.rowCount??100),width=Math.max(rows[0].length,existing?.gridProperties.columnCount??1);
  if(!existing)requests.push({addSheet:{properties:{sheetId:sid,title,gridProperties:{rowCount:height,columnCount:width,frozenRowCount:1}}}});
  else if(existing.gridProperties.rowCount<height||existing.gridProperties.columnCount<width)requests.push({updateSheetProperties:{properties:{sheetId:sid,gridProperties:{rowCount:height,columnCount:width}},fields:'gridProperties(rowCount,columnCount)'}});
  const values=rows.map(row=>({values:row.map(value=>value==null?{}:{userEnteredValue:typeof value==='number'?{numberValue:value}:typeof value==='boolean'?{boolValue:value}:{stringValue:/^[\s\u0000-\u001f]*[=+@-]/.test(value)?"'"+value:value}})}));
  // The managed cell range is replaced atomically, removing rows for erased profiles.
  requests.push({updateCells:{range:{sheetId:sid,startRowIndex:0,endRowIndex:height,startColumnIndex:0,endColumnIndex:rows[0].length},rows:values,fields:'userEnteredValue'}});
 }
 await checked(await googleFetch(base+':batchUpdate',{method:'POST',body:JSON.stringify({requests})}),'Google Sheets');
 const {error}=await client().from('vh_sheets_sync').upsert({register:'register',synced_at:new Date().toISOString()});
 if(error)throw error;
}

/* The booking behind this event has been erased, so the job carries the event itself. */
async function eraseEvent(calendar:string,event:string){
 const result=await googleFetch('https://www.googleapis.com/calendar/v3/calendars/'+encodeURIComponent(calendar)+'/events/'+encodeURIComponent(event),{method:'DELETE'});
 if(![404,410].includes(result.status))await checked(result,'Google Calendar');
}

async function syncCalendar(id:string){
 if(id.startsWith('erase|')){const [,calendar,event]=id.split('|');return eraseEvent(calendar,event);}
 const b=await one<RawBooking>('vh_bookings','id',id);
 if(!b)return;
 const [v,m,l,previous]=await Promise.all([
  one<RawVolunteer>('vh_volunteers','id',b.volunteer_id),one<{name:string}>('vh_missions','id',b.mission_id),
  one<{address:string;name:string}>('vh_locations','id',b.location_id),one<{calendar_id:string;event_id:string}>('vh_calendar_sync','booking_id',id)
 ]);
 const current=b.status!=='cancelled'&&!v?.deleted&&b.start_at&&b.end_at?calendarKey(b.location_id):null;
 const base=(calendar:string)=>'https://www.googleapis.com/calendar/v3/calendars/'+encodeURIComponent(calendar)+'/events';
 if(!current && b.start_at && b.status!=='cancelled' && !v?.deleted)throw new ProviderError('Configure a Google Calendar for this location.',0,true);
 if(previous&&previous.calendar_id!==current){
  const result=await googleFetch(base(previous.calendar_id)+'/'+encodeURIComponent(previous.event_id),{method:'DELETE'});
  if(![404,410].includes(result.status))await checked(result,'Google Calendar');
  const {error}=await client().from('vh_calendar_sync').delete().eq('booking_id',id);
  if(error)throw error;
 }
 if(!current || !b.start_at || !b.end_at || !v || !m || !l)return;
 const existing=previous?.calendar_id===current;
 const deterministic=existing?previous.event_id:hash(id+':'+current+':'+b.calendar_generation).slice(0,40);
 if(!existing){
  const {error}=await client().from('vh_calendar_sync').insert({booking_id:id,calendar_id:current,event_id:deterministic});
  if(error)throw error;
 }
 const event={summary:v.name+' — '+m.name,location:l.address||l.name,start:{dateTime:b.start_at,timeZone:zone},
  end:{dateTime:b.end_at,timeZone:zone},visibility:'private',description:'Booking '+b.number+' · The Village Crew'};
 const create=()=>googleFetch(base(current),{method:'POST',body:JSON.stringify({...event,id:deterministic})});
 const update=()=>googleFetch(base(current)+'/'+deterministic,{method:'PATCH',body:JSON.stringify(event)});
 let result=existing?await update():await create();
 if(result.status===404&&existing)result=await create();
 if(result.status===409)result=await update();
 await checked(result,'Google Calendar');
 const {data:linked,error}=await client().from('vh_calendar_sync').update({event_exists:true}).eq('booking_id',id).eq('event_id',deterministic).select('booking_id');
 if(error)throw error;
 // Erased while the event was being written: take it straight back off the calendar.
 if(!linked.length)return eraseEvent(current,deterministic);
 await rpc('village_queue',{p_kind:'sheets',p_subject:'register'});
}

const graph=()=> 'https://graph.facebook.com/'+env.WHATSAPP_GRAPH_API_VERSION+'/'+env.WHATSAPP_PHONE_NUMBER_ID;
const metaHeaders=()=>({Authorization:'Bearer '+env.WHATSAPP_ACCESS_TOKEN});
const uncertain='Delivery uncertain. Check your WhatsApp provider before retrying.';
const greenHeadings:Record<string,string>={
 booking:'You’re part of the village!', reminder:'A reminder for your next crew timing',
 instructions:'Your instructions for The Great Bhuvi Move', rescheduled:'Your crew timing has changed',
 cancelled:'Your crew timing was cancelled', thanks:'Thanks for showing up for The Great Bhuvi Move!'
};
async function markWhatsApp(id:string,template:string,status:string){
 const {error}=await client().from('vh_whatsapp_messages').update({status,updated_at:new Date().toISOString()}).eq('booking_id',id).eq('template',template);
 if(error)throw error;
 await rpc('village_queue',{p_kind:'sheets',p_subject:'register'});
}
async function findManagement(v:RawVolunteer){
 const {data,error}=await client().from('vh_booking_requests').select('request_id').eq('volunteer_id',v.id);
 if(error)throw error;
 return (data||[]).map(r=>managementToken(r.request_id)).find(t=>hash(t)===v.token_hash);
}
const notification=(subject:string)=>{const [id,kind='booking']=subject.split(':');return {id,kind};};
async function canStillSend(id:string,kind:string){
 if(await rpc<boolean>('village_whatsapp_allowed',{p_id:id,p_template:kind}))return true;
 const {error}=await client().from('vh_whatsapp_messages').update({status:'suppressed',updated_at:new Date().toISOString()})
  .eq('booking_id',id).eq('template',kind).eq('status','queued');
 if(error)throw error;
 return false;
}

/* The ID card goes out once per sign-up, so its message lists every timing. WhatsApp cuts captions at 1,024 characters. */
export function cardTimings(crew:Crew){
 const timings=crew.bookings.filter(b=>b.status==='confirmed').sort((a,b)=>(a.start||'9').localeCompare(b.start||'9'));
 return [...timings.slice(0,6).map(b=>'• '+slotLabel(b.start,b.end)+' · '+b.mission+', '+b.location),
  timings.length>6?'• and '+(timings.length-6)+' more in your Passport':null].filter(Boolean).join('\n');
}

async function sendWithGreen(green:NonNullable<ReturnType<typeof greenConfiguration>>,v:RawVolunteer,crew:Crew,booking:Crew['bookings'][number],kind:string){
 const token=await findManagement(v);
 if(!token)throw new ProviderError('Could not prepare the private Village Passport link.',0,true);
 const message=[
  'Hi '+v.name+'! '+greenHeadings[kind],
  ...(kind==='booking'?['This is your crew ID card, '+crew.number+'. Keep it handy.','Your timings (IST):\n'+cardTimings(crew)]:[
   crew.number+' · '+booking.mission+' · '+booking.location,
   booking.start&&booking.end?dayLabel(booking.start,true)+' · '+timeLabel(booking.start)+'–'+timeLabel(booking.end)+' IST':'Flexible timing · coordinate with Bhuvi']),
  kind==='instructions'?booking.instructions:null,
  'Your private Village Passport: '+green.appOrigin+'/manage/'+token
 ].filter(Boolean).join('\n\n');
 const chatId=v.phone.replace(/^\+/,'')+'@c.us';
 const image=kind==='booking'?await prepareCard({...crew,bookings:[booking]},'pass',booking.id):null;
 const options=image
  ?{body:greenCardUpload(chatId,crew.number,message,image.bytes)}
  :{headers:{'Content-Type':'application/json'},body:JSON.stringify({chatId,message,linkPreview:false})};
 if(!await canStillSend(booking.id,kind))return;
 try{
  const response=await fetch(green.endpoint(image?'sendFileByUpload':'sendMessage'),{
   ...options,method:'POST',signal:AbortSignal.timeout(18000),redirect:'error'
  });
  if(response.status>=500)throw new Error(uncertain);
  if(response.status===429)throw new ProviderError('GREEN API rate limited delivery.',429);
  if(!response.ok)throw new ProviderError('GREEN API rejected the notification (HTTP '+response.status+').',response.status,true);
  const {idMessage}=await response.json();
  if(typeof idMessage!=='string'||!idMessage||idMessage.length>200)throw new Error(uncertain);
  await rpc('village_whatsapp_accept',{p_id:booking.id,p_provider:greenMessageId(green.instance,idMessage),p_template:kind});
 }catch(error){
  if(error instanceof ProviderError)throw error;
  await markWhatsApp(booking.id,kind,'uncertain').catch(()=>{});
  throw new ProviderError(uncertain,0,true);
 }
}

async function sendWhatsApp(subject:string){
 const {id,kind}=notification(subject);
 const b=await one<RawBooking>('vh_bookings','id',id);
 if(!b)return;
 const [v,crew,allowed]=await Promise.all([
  one<RawVolunteer>('vh_volunteers','id',b.volunteer_id),getCrewById(b.volunteer_id),
  rpc<boolean>('village_whatsapp_allowed',{p_id:id,p_template:kind})
 ]);
 if(!allowed||!v?.phone||!crew){
  const {error}=await client().from('vh_whatsapp_messages').update({status:'suppressed',updated_at:new Date().toISOString()})
   .eq('booking_id',id).eq('template',kind).eq('status','queued');
  if(error)throw error;
  await rpc('village_queue',{p_kind:'sheets',p_subject:'register'});
  return;
 }
 const booking=crew.bookings.find(x=>x.id===id);
 if(!booking)return;
 const green=greenConfiguration();
 if(green)return sendWithGreen(green,v,crew,booking,kind);
 const name=templateName(kind);
 if(!name)throw new ProviderError('Configure and approve the selected WhatsApp template.',0,true);
 const ordered:Crew={...crew,bookings:[booking]};
 // Render the specific booking into the image delivered to WhatsApp, independent of the next-booking pass.
 const {bytes}=await prepareCard(ordered,'pass',booking.id);
 const form=new FormData();form.set('messaging_product','whatsapp');form.set('type','image/png');
 form.set('file',new Blob([new Uint8Array(bytes)],{type:'image/png'}),'village-crew.png');
 const others=kind==='booking'?crew.bookings.filter(x=>x.status==='confirmed'&&x.id!==id).length:0;
 const media=await checked(await fetch(graph()+'/media',{method:'POST',headers:metaHeaders(),body:form,signal:AbortSignal.timeout(15000)}),'WhatsApp media') as {id?:string};
 if(!media.id)throw new ProviderError('WhatsApp media did not return a file ID.');
 const components:unknown[]=[
  {type:'header',parameters:[{type:'image',image:{id:media.id}}]},
  {type:'body',parameters:[v.name,crew.number,booking.mission,booking.location,b.start_at?dayLabel(b.start_at,true):'Flexible',
   b.start_at&&b.end_at?timeLabel(b.start_at)+'–'+timeLabel(b.end_at)+(others?' (+'+others+' more on your pass)':''):'To be coordinated'].map(text=>({type:'text',text}))}
 ];
 if(env.WHATSAPP_TEMPLATE_MANAGE_BUTTON==='1'){
  const token=await findManagement(v);
  if(!token)throw new ProviderError('Could not prepare the private management button.',0,true);
  components.push({type:'button',sub_type:'url',index:0,parameters:[{type:'text',text:token}]});
 }
 if(!await canStillSend(id,kind))return;
 let provider:string|undefined;
 try{
  const response=await fetch(graph()+'/messages',{method:'POST',headers:{...metaHeaders(),'Content-Type':'application/json'},
   body:JSON.stringify({messaging_product:'whatsapp',to:v.phone.replace(/^\+/,''),type:'template',template:{
    name,language:{code:env.WHATSAPP_TEMPLATE_LANGUAGE},components
   }}),signal:AbortSignal.timeout(18000)});
  if(response.status>=500)throw new Error('uncertain');
  if(!response.ok){
   if(response.status===429)throw new ProviderError('WhatsApp rate limited delivery.',429);
   await markWhatsApp(id,kind,'failed');
   throw new ProviderError('WhatsApp rejected the notification (HTTP '+response.status+'). Check template approval and configuration.',response.status,true);
  }
  provider=(await response.json()).messages?.[0]?.id;
  if(!provider)throw new Error('uncertain');
  await rpc('village_whatsapp_accept',{p_id:id,p_provider:provider,p_template:kind});
 }catch(error){
  if(error instanceof ProviderError)throw error;
  await markWhatsApp(id,kind,'uncertain').catch(()=>{});
  throw new ProviderError(uncertain,0,true);
 }
}

async function storageCleanup(path:string){
 const [photo,card]=await Promise.all([one('vh_volunteer_photos','path',path),one('vh_crew_cards','path',path)]);
 if(!photo&&!card)await remove(path);
}

export async function checkProviderHealth(locations:string[]) {
 const green=greenConfiguration();
 const probe=async(read:()=>Promise<boolean>)=>{
  try{return await read()?'Connected':'Access or configuration needs attention';}
  catch(error){return error instanceof ProviderError?error.message:'Connection could not be verified';}
 };
 const [database,storage,sheets,whatsapp,templates,...calendars]=await Promise.all([
  probe(async()=>Boolean(await rpc('village_catalogue'))),
  probe(async()=>{const {data,error}=await client().storage.getBucket(bucket);return !error&&data.public===false;}),
  sheetsReady()?probe(async()=>(await googleFetch('https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(env.GOOGLE_SHEETS_SPREADSHEET_ID!)+'?fields=spreadsheetId')).ok):'Unconfigured',
  green?probe(async()=>{
   const result=await fetch(green.endpoint('getStateInstance'),{cache:'no-store',signal:AbortSignal.timeout(10000),redirect:'error'});
   return result.ok&&(await result.json()).stateInstance==='authorized';
  }):cloudEnabled()?probe(async()=>(await fetch(graph()+'?fields=id',{headers:metaHeaders(),signal:AbortSignal.timeout(10000)})).ok):
   greenProblem()!,
  green?'Crew card images and private Passport links':cloudEnabled()&&env.WHATSAPP_BUSINESS_ACCOUNT_ID?(async()=>{
   try{
    const q=new URLSearchParams({name:templateName('booking')!,fields:'name,status,language'});
    const result=await fetch('https://graph.facebook.com/'+env.WHATSAPP_GRAPH_API_VERSION+'/'+env.WHATSAPP_BUSINESS_ACCOUNT_ID+'/message_templates?'+q,
     {headers:metaHeaders(),signal:AbortSignal.timeout(10000)});
    if(!result.ok)return 'Template lookup failed. Verify account access.';
    const rows=(await result.json()).data as {status:string;language:string}[]|undefined;
    const value=rows?.find(t=>t.language===env.WHATSAPP_TEMPLATE_LANGUAGE)?.status;
    return value==='APPROVED'?'Booking template approved':value?'Booking template is '+value.toLowerCase().replaceAll('_',' '):'Configured booking template and language not found';
   }catch{return 'Template status could not be verified';}
  })():'Unconfigured',
  ...locations.map(id=>googleAuthConfigured()&&calendarKey(id)?probe(async()=>(await googleFetch('https://www.googleapis.com/calendar/v3/calendars/'+encodeURIComponent(calendarKey(id)!)+'/events?maxResults=1&fields=kind')).ok):'Unconfigured')
 ]);
 return {database,storage,sheets,whatsapp,[green?'WhatsApp format':'WhatsApp template']:templates,...Object.fromEntries(calendars.map((status,i)=>['calendar:'+locations[i],status]))};
}

export async function processJobs(limit=4,scope:'all'|'sheets'|'cleanup'|'whatsapp'='all'){
 const sheetJobs=sheetsReady()?['sheets']:[];
 const kinds=scope==='sheets'?sheetJobs:scope==='whatsapp'?(whatsappEnabled()?['whatsapp']:[]):['storage',...sheetJobs,...(calendarReady()?['calendar']:[]),...(scope==='all'&&whatsappEnabled()?['whatsapp']:[])];
 if(!kinds.length)return 0;
 for(let count=0;count<limit;count++){
  const [job]=await rpc<Job[]>('village_claim',{p_kinds:kinds});
  if(!job)return count;
  let error:string|null=null,terminal=false;
  try {
   if(job.kind==='sheets')await mirrorSheets();
   if(job.kind==='calendar')await syncCalendar(job.subject);
   if(job.kind==='whatsapp')await sendWhatsApp(job.subject);
   if(job.kind==='storage')await storageCleanup(job.subject);
  }catch(caught){
   error=caught instanceof ProviderError?caught.message:'Could not complete '+job.kind+' sync. Check access and retry.';
   terminal=caught instanceof ProviderError&&caught.terminal;
   if(job.kind==='whatsapp'&&(terminal||job.attempts>=6)&&error!==uncertain){
    const {id,kind}=notification(job.subject);
    await markWhatsApp(id,kind,'failed').catch(()=>{});
   }
  }
  await rpc('village_finish',{p_kind:job.kind,p_subject:job.subject,p_lease:job.lease_id,p_revision:job.revision,p_error:error,p_terminal:terminal});
 }
 return limit;
}

/* Sends a waiting ID card without holding up the person who just joined. The scheduler picks up anything this misses. */
export async function sendCards(wait=0){
 if(!whatsappEnabled())return;
 if(wait)await new Promise(resolve=>setTimeout(resolve,wait));
 try{await processJobs(3,'whatsapp');}
 catch{console.error('Could not start the queued WhatsApp cards.');}
}

export async function syncSheetsNow(){
 await rpc('village_queue',{p_kind:'sheets',p_subject:'register'});
 await processJobs(1,'sheets');
 const {data,error}=await client().from('vh_integration_outbox').select('state,error')
  .eq('kind','sheets').eq('subject','register').single();
 if(error)throw error;
 return {synced:data.state==='done',error:data.error as string|null};
}

