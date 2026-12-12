import {demo,rpc} from '@/lib/db';
import {checkProviderHealth} from '@/lib/providers';
import {fail,rate,staff} from '@/lib/security';
import type {HQData} from '@/lib/hq';
export async function GET(request:Request){
 try{
  const actor=await staff();
  if(demo||!actor?.admin)return Response.json({error:'Administrator access is required.'},{status:403});
  if(!await rate(request,'health',12))return Response.json({error:'Try again in a few minutes.'},{status:429});
  const data=await rpc<HQData>('village_staff',{p_user:actor.id,p_search:null,p_booking:null});
  return Response.json(await checkProviderHealth(data.locations.map(l=>l.id)),{headers:{'Cache-Control':'no-store'}});
 }catch(error){return fail(error);}
}
