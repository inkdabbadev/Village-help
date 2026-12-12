import {createClient} from '@supabase/supabase-js';
import {cookies} from 'next/headers';
import {z} from 'zod';
import {rpc} from '@/lib/db';
import {fail,limitedJson,rate,sameOrigin} from '@/lib/security';
export async function POST(request:Request){
 if(!sameOrigin(request))return new Response(null,{status:403});
 const jar=await cookies();
 try{
  const body=await limitedJson(request,1800);
  if(z.object({logout:z.literal(true)}).safeParse(body).success){jar.delete('village_staff');return Response.json({ok:true});}
  const key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,url=process.env.NEXT_PUBLIC_SUPABASE_URL;
  if(!key||!url)return Response.json({error:'Staff sign-in is unconfigured.'},{status:503});
  if(!await rate(request,'staff_login',12))return Response.json({error:'Try again in a few minutes.'},{status:429});
  const input=z.object({email:z.email().max(180),password:z.string().min(1).max(250)}).safeParse(body);
  if(!input.success)return Response.json({error:'Enter your staff email and password.'},{status:400});
  const client=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data,error}=await client.auth.signInWithPassword(input.data);
  if(error||!data.session)return Response.json({error:'Those details could not sign you in.'},{status:401});
  const role=await rpc<{admin:boolean;locations:string[]}>('village_role',{p_user:data.user.id});
  if(!role.admin&&!role.locations.length)return Response.json({error:'This account does not have Moving HQ access.'},{status:403});
  jar.set('village_staff',data.session.access_token,{httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'strict',maxAge:data.session.expires_in,path:'/'});
  return Response.json({ok:true});
 }catch(error){return fail(error);}
}
