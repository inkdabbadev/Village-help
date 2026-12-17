import {z} from 'zod';
import {readAftermoveAdmission} from '@/lib/aftermove-server';
import type {AftermoveHQ} from '@/lib/aftermove';
import {rpc} from '@/lib/db';
import {fail,limitedJson,rate,sameOrigin,staff} from '@/lib/security';

const stars=z.number().int().min(1).max(100);
const count=z.number().int().min(1).max(1000);
const options=z.discriminatedUnion('action',[
 z.object({action:z.literal('settings'),threshold:z.number().int().min(1).max(1000),
  missionStars:stars,contributionStars:stars,referralStars:stars,milestoneTarget:count,milestoneStars:stars,streakTarget:z.number().int().min(2).max(365),streakStars:stars,
  reward:z.string().trim().min(1).max(90),capacity:z.number().int().min(0).max(10000),
  budget:z.number().int().min(0).max(100000000).nullable(),venue:z.string().trim().max(300),startsAt:z.iso.datetime({offset:true}).nullable(),
  teasers:z.array(z.object({at:z.number().int().min(1).max(1000),text:z.string().trim().min(1).max(300)})).max(10)
   .refine(items=>new Set(items.map(item=>item.at)).size===items.length)}),
 z.object({action:z.literal('publish')}),
 z.object({action:z.literal('unpublish')}),
 z.object({action:z.literal('read')}),
 z.object({action:z.literal('invite'),member:z.uuid()}),
 z.object({action:z.literal('verify_referral'),member:z.uuid()}),
 z.object({action:z.literal('contribution'),member:z.uuid(),date:z.iso.date(),label:z.string().trim().min(1).max(100),request:z.uuid()}),
 z.object({action:z.literal('rsvp'),ticket:z.uuid(),value:z.enum(['pending','going','declined'])}),
 z.object({action:z.literal('admit'),code:z.string().min(1).max(160)})
]);

export async function POST(request:Request){
 if(!sameOrigin(request))return new Response(null,{status:403});
 try{
  const actor=await staff();
  if(!actor?.admin)return new Response(null,{status:403});
  if(!await rate(request,'aftermove_hq',90))return new Response(null,{status:429});
  const input=options.safeParse(await limitedJson(request,12000));
  if(!input.success)return Response.json({error:'Check the Aftermove form and try again.'},{status:400});
  const {action}=input.data;
  let body:object=input.data;
  if(input.data.action==='admit'){
   const id=readAftermoveAdmission(input.data.code);
   if(!id)return Response.json({error:'That QR code is not a valid Aftermove ticket.'},{status:400});
   body={ticket:id};
  }
  const result=await rpc<AftermoveHQ>('village_aftermove_admin',{p_admin:actor.id,p_action:action,p_body:body});
  return Response.json(result,{headers:{'Cache-Control':'private, no-store'}});
 }catch(error){return fail(error);}
}
