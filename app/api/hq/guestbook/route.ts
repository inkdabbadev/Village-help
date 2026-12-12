import {z} from 'zod';
import {rpc} from '@/lib/db';
import {fail,limitedJson,rate,sameOrigin,staff} from '@/lib/security';
import type {GuestbookReview} from '@/lib/village-story';

const action=z.object({action:z.enum(['approve','hide']),member:z.uuid()});
export async function POST(request:Request){
 if(!sameOrigin(request))return new Response(null,{status:403});
 try{
  const session=await staff();
  if(!session?.admin)return new Response(null,{status:403});
  if(!await rate(request,'guestbook_review',35))return new Response(null,{status:429});
  const parsed=action.safeParse(await limitedJson(request,1000));
  if(!parsed.success)return new Response(null,{status:400});
  const notes=await rpc<GuestbookReview[]>('village_guestbook_review',{p_admin:session.id,p_action:parsed.data.action,p_member:parsed.data.member});
  return Response.json({notes},{headers:{'Cache-Control':'private, no-store'}});
 }catch(error){return fail(error);}
}
