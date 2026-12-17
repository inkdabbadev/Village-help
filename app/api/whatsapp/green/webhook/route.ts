import {z} from 'zod';
import {rpc,supabase} from '@/lib/db';
import {greenDeliveryStatus,greenMessageId} from '@/lib/green-api';
import {equals,fail,hash,limitedJson} from '@/lib/security';

const envelope=z.object({typeWebhook:z.string()});
const receipt=z.object({
 instanceData:z.object({idInstance:z.union([z.number().int(),z.string()])}),
 idMessage:z.string().min(1).max(200),
 status:z.string().optional(),
 statusMessage:z.string().optional(),
 sendByApi:z.boolean().optional()
});

export async function POST(request:Request){
 const secret=process.env.GREEN_API_WEBHOOK_TOKEN;
 const instance=process.env.GREEN_API_INSTANCE_ID;
 const authorization=request.headers.get('authorization');
 if(!secret||!instance||!authorization||!supabase||!equals(authorization,'Bearer '+secret)){
  return new Response(null,{status:403});
 }
 try{
  const body=await limitedJson(request,64000);
  const event=envelope.safeParse(body);
  if(!event.success)return new Response(null,{status:400});
  if(event.data.typeWebhook!=='outgoingMessageStatus')return new Response();
  const parsed=receipt.safeParse(body);
  if(!parsed.success)return new Response(null,{status:400});
  const data=parsed.data;
  if(String(data.instanceData.idInstance)!==instance||data.sendByApi===false)return new Response();
  const status=greenDeliveryStatus(data.status??data.statusMessage??'');
  if(!status)return new Response();
  const id=greenMessageId(instance,data.idMessage);
  await rpc('village_webhook',{p_key:hash(id+':'+status),p_provider:id,p_status:status});
  return new Response();
 }catch(error){return fail(error);}
}
