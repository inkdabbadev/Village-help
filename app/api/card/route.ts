import {forScreen,prepareCard,signedCard,type Variant} from '@/lib/cards';
import {getCrew,getCrewById,photoBytes} from '@/lib/crew';
import {fail,privateResponse,staff,uuidRE,validToken} from '@/lib/security';
export async function GET(request:Request) {
 const url=new URL(request.url);
 const variant=url.searchParams.get('variant') as Variant;
 const portrait=url.searchParams.get('variant')==='portrait';
 if (!portrait && !['pass','story'].includes(variant)) return new Response(null,{status:400});
 const token=url.searchParams.get('key');
 const id=url.searchParams.get('crew');
 try {
  const actor=id && uuidRE.test(id) ? await staff() : null;
  const crew=validToken(token)?await getCrew(token):actor?.admin && id?await getCrewById(id):null;
  if (!crew) return new Response(null,{status:404});
  if (portrait) {
   const photo=await photoBytes(crew.id);
   return photo?privateResponse(new Uint8Array(photo),{'Content-Type':'image/jpeg'}):new Response(null,{status:404});
  }
  const bookingId=url.searchParams.get('booking');
  const booking=bookingId&&variant==='pass'?crew.bookings.find(b=>b.id===bookingId):null;
  if(bookingId&&!booking)return new Response(null,{status:404});
  const {path,bytes}=await prepareCard(booking?{...crew,bookings:[booking]}:crew,variant,booking?.id,Boolean(actor?.admin&&url.searchParams.has('refresh')));
  if (url.searchParams.get('signed')==='1') {
   const signed=await signedCard(path);
   if (signed) return privateResponse(JSON.stringify({url:signed}),{'Content-Type':'application/json'});
  }
  if (url.searchParams.get('inline')==='1') return privateResponse(new Uint8Array(await forScreen(bytes)),{'Content-Type':'image/webp','Content-Disposition':'inline'});
  return privateResponse(new Uint8Array(bytes),{'Content-Type':'image/png','Content-Disposition':'attachment; filename="'+crew.number+'-'+variant+'.png"'});
 } catch(error){return fail(error);}
}
