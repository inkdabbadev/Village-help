import {z} from 'zod';
import {after} from 'next/server';
import {DatabaseError,demo,removeCrewFiles,rpc} from '@/lib/db';
import {processJobs} from '@/lib/providers';
import {notificationEnabled,notificationTypes,photoBytes} from '@/lib/crew';
import {fail,limitedJson,privateResponse,rate,readAttendance,sameOrigin,staff,uuidRE} from '@/lib/security';
import type {HQData} from '@/lib/hq';

const id=z.string().regex(/^[\w-]{1,50}$/);
const time=z.iso.datetime({offset:true}).nullable();
const https=z.union([z.literal(''),z.url({protocol:/^https$/}).max(400)]);
const capacity=z.number().int().min(1).max(1000);
const basic=z.object({action:z.enum(['cancel','check_in','check_out','complete','no_show']),booking:z.uuid()});
const notify=z.object({action:z.literal('notify'),booking:z.uuid(),notification:z.enum(notificationTypes),reviewed:z.boolean().optional()});
const timed=z.object({action:z.enum(['correct','reschedule']),booking:z.uuid(),start:time,end:time,mission:id.optional()});
const schema=z.union([basic,notify,timed,
 z.object({action:z.enum(['photo','erase','deactivate']),crew:z.uuid()}),
 z.object({action:z.literal('retry')}),
 z.object({action:z.literal('capacity'),location:id,capacity}),
 z.object({action:z.literal('location'),location:id,name:z.string().trim().min(1).max(75),locality:z.string().max(150),
  address:z.string().max(400),maps:https,captain:z.string().max(90),captainPhone:z.string().max(30),
  instructions:z.string().max(500),group:https,color:z.string().regex(/^#[a-f\d]{6}$/i),icon:z.enum(['home','studio','plant','heart','box','zap']),active:z.boolean()}),
 z.object({action:z.literal('mission'),mission:id,capacity:capacity.optional(),urgent:z.boolean().optional(),completed:z.boolean().optional()}),
 z.object({action:z.literal('block'),location:id,start:z.iso.datetime({offset:true}),capacity:capacity.nullable(),open:z.boolean()}),
 z.object({action:z.literal('hours'),location:id,start:z.iso.datetime({offset:true}),end:z.iso.datetime({offset:true}),capacity:capacity.nullable(),open:z.boolean()})
]);
export async function GET(request:Request){
 try {
  const actor=await staff();
  if(!actor)return Response.json({error:'Staff sign-in required.'},{status:401});
  const q=new URL(request.url).searchParams,scan=q.get('scan'),search=q.get('crew'),photo=q.get('photo'),desk=q.get('desk');
  if(desk&&!id.safeParse(desk).success)return Response.json({error:'Choose a location desk.'},{status:400});
  const booking=scan?readAttendance(scan):photo&&uuidRE.test(photo)?photo:null;
  if((scan||photo)&&!booking)return Response.json({error:'This pass could not be recognised.'},{status:400});
  if(search&&!/^VLG-\d{4,12}$/i.test(search.trim()))return Response.json({error:'Enter a crew number such as VLG-0001.'},{status:400});
  const data=await rpc<HQData>('village_staff',{p_user:actor.id,p_search:search?.trim()||null,p_booking:booking});
  if(desk){
   if(!data.locations.some(l=>l.id===desk))return Response.json({error:'Access to this location is restricted.'},{status:403});
   data.bookings=data.bookings.filter(b=>b.locationId===desk);
  }
  if(scan&&!data.bookings.length)return Response.json({error:'This pass belongs to another location or is unavailable.'},{status:404});
  if(photo){
   const record=data.bookings[0],bytes=record?.photo?await photoBytes(record.crewId):null;
   return bytes?privateResponse(new Uint8Array(bytes),{'Content-Type':'image/jpeg'}):new Response(null,{status:404});
  }
  return Response.json(data,{headers:{'Cache-Control':'no-store'}});
 } catch(error){return fail(error);}
}
export async function POST(request:Request){
 if(!sameOrigin(request))return new Response(null,{status:403});
 try{
  const actor=await staff();if(!actor)return Response.json({error:'Staff sign-in required.'},{status:401});
  if(!await rate(request,'staff_change',120))return Response.json({error:'Try again in a few minutes.'},{status:429});
  const input=schema.safeParse(await limitedJson(request,4000));
  if(!input.success)return Response.json({error:'Review the values and try again.'},{status:400});
  if(input.data.action==='notify'&&(!actor.admin||!notificationEnabled(input.data.notification)))return Response.json({error:'This WhatsApp notification is unavailable.'},{status:403});
  if(input.data.action==='erase')return await erase(actor.id,input.data.crew);
  await rpc('village_staff_action',{p_user:actor.id,p_body:input.data});
  return Response.json({ok:true});
 }catch(error){return fail(error);}
}

/* Deletes the person from the database first, then their stored files, then the mirrors. */
async function erase(admin:string,crew:string){
 let erased:{number:string;bookings:number;files:string[]};
 try{erased=await rpc('village_erase_crew',{p_user:admin,p_id:crew});}
 catch(error){
  if(error instanceof DatabaseError&&['PGRST202','42883'].includes(error.code||''))
   return Response.json({error:'Nothing was deleted. Run the new database migration (202612160011_erase_crew.sql) in Supabase first.'},{status:503});
  throw error;
 }
 let files=true;
 try{await removeCrewFiles(crew,erased.files);}
 catch{files=false;console.error('Stored files for an erased profile are queued for removal.');}
 if(!demo)after(async()=>{
  try{await processJobs(6,'cleanup');}catch{console.error('Could not start the clean-up after an erased profile.');}
 });
 return Response.json({ok:true,number:erased.number,bookings:erased.bookings,files});
}
