import {after} from 'next/server';
import {demo,rpc} from '@/lib/db';
import {cloudEnabled,phone,requestSchema} from '@/lib/crew';
import {sheetsReady} from '@/lib/google-auth';
import {processJobs} from '@/lib/providers';
import {fail,hash,limitedJson,managementToken,rate,sameOrigin} from '@/lib/security';
import type {Crew} from '@/lib/domain';
export async function POST(request:Request){
 if (!sameOrigin(request)) return Response.json({error:'Invalid origin.'},{status:403});
 try {
  if (!await rate(request,'register',30)) return Response.json({error:'Too many attempts. Try again in a few minutes.'},{status:429});
  const parsed=requestSchema.safeParse(await limitedJson(request,16000));
  if(!parsed.success) return Response.json({error:'Check your name, designation and selected time.'},{status:400});
  const {id,token,profile,bookings,photoPending}=parsed.data;
  const number=profile && phone(profile.phone);
  if (!token && (!profile || !number)) return Response.json({error:'Enter a valid WhatsApp number with its country code.'},{status:400});
  const manage=token||managementToken(id);
  const body={...(token?{}:{...profile,phone:number,photoPending:Boolean(photoPending)}),bookings};
  const crew=await rpc<Crew|null>('village_reserve',{p_hash:hash(manage),p_request:id,p_fingerprint:hash(JSON.stringify(body)),p_body:body,p_returning:Boolean(token),p_whatsapp:cloudEnabled()});
  if (!crew) return Response.json({error:'This private management link is no longer active.'},{status:404});
  if(!demo&&sheetsReady()){
   after(async()=>{
    try{await processJobs(2,'sheets');}
    catch{console.error('Could not start the queued Google Sheets sync.');}
   });
  }
  return Response.json({crew,token:manage,owner:process.env.OWNER_WHATSAPP_NUMBER},{headers:{'Cache-Control':'no-store'}});
 } catch(error){return fail(error);}
}
