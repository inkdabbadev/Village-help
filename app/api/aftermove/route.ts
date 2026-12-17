import {z} from 'zod';
import {getAftermove} from '@/lib/aftermove-server';
import type {AftermovePassport} from '@/lib/aftermove';
import {rpc} from '@/lib/db';
import {fail,hash,limitedJson,rate,sameOrigin,validToken} from '@/lib/security';

const change=z.discriminatedUnion('action',[
 z.object({action:z.literal('open')}),
 z.object({action:z.literal('rsvp'),value:z.enum(['going','declined'])})
]);

function passportToken(request:Request){
 const token=request.headers.get('authorization')?.replace(/^Bearer /,'');
 return validToken(token)?token:null;
}

export async function GET(request:Request){
 const token=passportToken(request);
 if(!token)return new Response(null,{status:401});
 try{
  const data=await getAftermove(token);
  if(!data)return new Response(null,{status:404});
  return Response.json(data,{headers:{'Cache-Control':'private, no-store'}});
 }catch(error){return fail(error);}
}

export async function POST(request:Request){
 const token=passportToken(request);
 if(!token||!sameOrigin(request))return new Response(null,{status:403});
 try{
  if(!await rate(request,'aftermove_passport',40))return Response.json({error:'Try again in a moment.'},{status:429});
  const input=change.safeParse(await limitedJson(request,1000));
  if(!input.success)return Response.json({error:'Choose a valid Passport action.'},{status:400});
  const result=await rpc<AftermovePassport>('village_aftermove_participant',{
   p_hash:hash(token),p_action:input.data.action,p_value:input.data.action==='rsvp'?input.data.value:null
  });
  return Response.json(result,{headers:{'Cache-Control':'private, no-store'}});
 }catch(error){return fail(error);}
}
