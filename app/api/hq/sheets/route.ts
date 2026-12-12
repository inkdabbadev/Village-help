import {demo} from '@/lib/db';
import {sheetsReady} from '@/lib/google-auth';
import {syncSheetsNow} from '@/lib/providers';
import {fail,rate,sameOrigin,staff} from '@/lib/security';

export async function POST(request:Request){
 if(!sameOrigin(request))return Response.json({error:'Invalid origin.'},{status:403});
 try{
  const actor=await staff();
  if(!actor?.admin)return Response.json({error:'Moving HQ admin access is required.'},{status:403});
  if(demo||!sheetsReady())return Response.json({error:'Google Sheets sync has not been configured.'},{status:409});
  if(!await rate(request,'sheets_sync',10))return Response.json({error:'Try again in a few minutes.'},{status:429});
  const result=await syncSheetsNow();
  if(result.error)return Response.json({error:result.error},{status:503});
  return Response.json({synced:result.synced},{headers:{'Cache-Control':'no-store'}});
 }catch(error){return fail(error);}
}
