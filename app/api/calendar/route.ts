import {getCrew} from '@/lib/crew';
import {calStamp} from '@/lib/domain';
import {fail,privateResponse,validToken} from '@/lib/security';
const escape=(v:string)=>v.replace(/[\\;,\r\n]/g,s=>s==='\r'?'':s==='\n'?'\\n':'\\'+s);
const fold=(line:string)=>{
 const result:string[]=[];let part='';let size=0;
 for (const char of line) {
  const length=Buffer.byteLength(char);
  if(size+length>75){result.push(part);part=' ';size=1;}
  part+=char;size+=length;
 }
 return [...result,part].join('\r\n');
};
export async function GET(request:Request){
 const url=new URL(request.url),token=url.searchParams.get('key');
 if(!validToken(token)) return new Response(null,{status:404});
 try{
  const b=(await getCrew(token))?.bookings.find(b=>b.id===url.searchParams.get('booking') && b.status!=='cancelled');
  if(!b?.start||!b.end) return new Response(null,{status:404});
  const content=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//The Village Crew//Moving HQ//EN','BEGIN:VEVENT',
   'UID:'+b.id+'@village-crew','DTSTAMP:'+calStamp(new Date().toISOString()),'DTSTART:'+calStamp(b.start),'DTEND:'+calStamp(b.end),
   'SUMMARY:'+escape(b.mission+' — The Village Crew'),'LOCATION:'+escape(b.address||b.location),'END:VEVENT','END:VCALENDAR',''].map(fold).join('\r\n');
  return privateResponse(content,{'Content-Type':'text/calendar; charset=utf-8','Content-Disposition':'attachment; filename="village-booking.ics"'});
 }catch(error){return fail(error);}
}
