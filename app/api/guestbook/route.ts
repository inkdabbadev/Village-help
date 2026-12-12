import {z} from 'zod';
import {rpc} from '@/lib/db';
import {fail,hash,limitedJson,rate,sameOrigin,validToken} from '@/lib/security';
import type {GuestNote} from '@/lib/village-story';

const write=z.discriminatedUnion('action',[
 z.object({action:z.literal('save'),message:z.string().trim().min(2).max(280),signature:z.string().trim().max(40),public:z.boolean()}),
 z.object({action:z.literal('delete')}),
]);
function access(request:Request){
 const token=request.headers.get('authorization')?.replace(/^Bearer /,'');
 return validToken(token)?hash(token):null;
}
export async function GET(request:Request){
 const p_hash=access(request);
 if(!p_hash)return Response.json({error:'Open your private crew link to use the guestbook.'},{status:401});
 try{
  if(!await rate(request,'guestbook_read',60))return Response.json({error:'Try again in a little while.'},{status:429});
  return Response.json({note:await rpc<GuestNote|null>('village_guestbook',{p_hash,p_action:'read'})},{headers:{'Cache-Control':'private, no-store'}});
 }catch(error){return fail(error);}
}
export async function POST(request:Request){
 const p_hash=access(request);
 if(!p_hash||!sameOrigin(request))return Response.json({error:'Open your private crew link to use the guestbook.'},{status:403});
 try{
  if(!await rate(request,'guestbook_write',20))return Response.json({error:'Try again in a little while.'},{status:429});
  const result=write.safeParse(await limitedJson(request,2000));
  if(!result.success)return Response.json({error:'Write a note between 2 and 280 characters.'},{status:400});
  const note=result.data;
  return Response.json({note:await rpc<GuestNote|null>('village_guestbook',{
   p_hash,p_action:note.action,...(note.action==='save'?{p_message:note.message,p_signature:note.signature,p_public:note.public}:{})
  })},{headers:{'Cache-Control':'private, no-store'}});
 }catch(error){return fail(error);}
}
