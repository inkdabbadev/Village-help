import {after} from 'next/server';
import {DatabaseError,demo,rpc} from '@/lib/db';
import {whatsappEnabled,phone,requestSchema} from '@/lib/crew';
import {sheetsReady} from '@/lib/google-auth';
import {processJobs,sendCards} from '@/lib/providers';
import {fail,hash,limitedJson,managementToken,rate,sameOrigin} from '@/lib/security';
import type {Crew} from '@/lib/domain';
export const maxDuration=120;
export async function POST(request:Request){
 if (!sameOrigin(request)) return Response.json({error:'Invalid origin.'},{status:403});
 try {
  if (!await rate(request,'register',30)) return Response.json({error:'Too many attempts. Try again in a few minutes.'},{status:429});
  const parsed=requestSchema.safeParse(await limitedJson(request,16000));
  if(!parsed.success) return Response.json({error:'Check your name, designation and selected time.'},{status:400});
  const {id,token,profile,bookings,photoPending,referral,again}=parsed.data;
  const number=profile && phone(profile.phone);
  if (!token && (!profile || !number)) return Response.json({error:'Enter a valid WhatsApp number with its country code.'},{status:400});
  if(profile&&number&&!token&&!again&&await alreadyJoined(number,profile.name,id))
   return Response.json({joined:true,error:'This name and number are already on the crew.'},{status:409});
  const manage=token||managementToken(id);
  const body={...(token?{}:{...profile,phone:number,photoPending:Boolean(photoPending)}),bookings};
  const invite=token?undefined:referral?.toUpperCase();
  const args={p_hash:hash(manage),p_request:id,p_fingerprint:hash(JSON.stringify(invite?{...body,referral:invite}:body)),p_body:body,p_returning:Boolean(token),p_whatsapp:!demo&&whatsappEnabled()};
  const crew=await rpc<Crew|null>(invite?'village_reserve_with_referral':'village_reserve',invite?{...args,p_referral:invite}:args);
  if (!crew) return Response.json({error:'This private management link is no longer active.'},{status:404});
  if(!demo&&sheetsReady()){
   after(async()=>{
    try{await processJobs(2,'sheets');}
    catch{console.error('Could not start the queued Google Sheets sync.');}
   });
  }
  // With a portrait on its way, saving it sends the card. This later try covers a portrait that never arrives.
  if(!demo)after(()=>sendCards(photoPending?33_000:0));
  return Response.json({crew,token:manage,owner:process.env.OWNER_WHATSAPP_NUMBER},{headers:{'Cache-Control':'no-store'}});
 } catch(error){return fail(error);}
}

/* A courtesy check. If it can't run, joining still works and Moving HQ flags the double entry. */
async function alreadyJoined(number:string,name:string,request:string){
 try{return await rpc<boolean>('village_already_joined',{p_phone:number,p_name:name,p_request:request});}
 catch(error){console.error('Could not check for a double entry',error instanceof DatabaseError?error.code:'');return false;}
}
