import {demo,rpc,supabase} from '@/lib/db';
import {equals,fail} from '@/lib/security';
import {processJobs} from '@/lib/providers';
export const maxDuration=180;
export async function GET(request:Request){
 const secret=process.env.CRON_SECRET;
 if(demo||!supabase||!secret||secret.length<24||!equals(request.headers.get('authorization')||'','Bearer '+secret))return new Response(null,{status:404});
 try{
  const erased=await rpc<number>('village_retention');
  return Response.json({erased,processed:await processJobs()},{headers:{'Cache-Control':'no-store'}});
 }catch(error){return fail(error);}
}
