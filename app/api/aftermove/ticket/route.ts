import {getAftermove} from '@/lib/aftermove-server';
import {forScreen} from '@/lib/cards';
import {renderGoldenTicket} from '@/lib/aftermove-ticket';
import {fail,privateResponse,validToken} from '@/lib/security';

export async function GET(request:Request){
 const params=new URL(request.url).searchParams;
 const token=params.get('key');
 if(!validToken(token))return new Response(null,{status:404});
 try{
  const data=await getAftermove(token);
  if(!data?.ticket||!data.ticket.opened)return new Response(null,{status:404});
  const share=params.get('variant')==='share';
  const bytes=await renderGoldenTicket(data.ticket,share);
  if(params.get('inline')==='1')return privateResponse(new Uint8Array(await forScreen(bytes)),{'Content-Type':'image/webp','Content-Disposition':'inline'});
  return privateResponse(new Uint8Array(bytes),{'Content-Type':'image/png',
   'Content-Disposition':'attachment; filename="aftermove-'+data.ticket.number+(share?'-keepsake':'')+'.png"'});
 } catch(error){return fail(error);}
}
