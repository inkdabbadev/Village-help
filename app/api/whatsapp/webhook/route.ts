import {createHmac} from 'node:crypto';
import {rpc,supabase} from '@/lib/db';
import {equals,fail,hash,limitedBody} from '@/lib/security';
import {z} from 'zod';
const shape=z.object({entry:z.array(z.object({changes:z.array(z.object({field:z.string(),value:z.object({
 metadata:z.object({phone_number_id:z.string()}).optional(),
 statuses:z.array(z.object({id:z.string().max(240),status:z.string(),timestamp:z.string().optional()})).optional()
})}))}))});

export function GET(request:Request){
 const q=new URL(request.url).searchParams,token=process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN;
 return token&&q.get('hub.mode')==='subscribe'&&equals(q.get('hub.verify_token')||'',token)?new Response(q.get('hub.challenge')||''):new Response(null,{status:403});
}
export async function POST(request:Request){
 const secret=process.env.WHATSAPP_APP_SECRET,signature=request.headers.get('x-hub-signature-256');
 if(!secret||!signature||!supabase)return new Response(null,{status:403});
 try{
  const raw=await limitedBody(request,256000);
  if(!equals(signature,'sha256='+createHmac('sha256',secret).update(raw).digest('hex')))return new Response(null,{status:403});
  let content:unknown;
  try{content=JSON.parse(raw.toString('utf8'));}catch{return new Response(null,{status:400});}
  const parsed=shape.safeParse(content);
  if(!parsed.success)return new Response(null,{status:400});
  for(const entry of parsed.data.entry)for(const change of entry.changes){
   if(change.field!=='messages'||change.value.metadata?.phone_number_id!==process.env.WHATSAPP_PHONE_NUMBER_ID)continue;
   for(const status of change.value.statuses||[])if(['sent','delivered','read','failed'].includes(status.status)){
    await rpc('village_webhook',{p_key:hash([status.id,status.status,status.timestamp].join(':')),p_provider:status.id,p_status:status.status});
   }
  }
  return Response.json({ok:true});
 }catch(error){return fail(error);}
}
