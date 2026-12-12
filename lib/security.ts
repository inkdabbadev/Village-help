import {createHash,createHmac,timingSafeEqual,randomBytes} from 'node:crypto';
import {cookies} from 'next/headers';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {DatabaseError,demo,enableLocalStaff,localStaff,memoryPreview,previewPath,rpc,supabase} from './db';

const globalSecrets = globalThis as typeof globalThis & { villageDemoKey?: string };
function secret(){
 const value=process.env.VILLAGE_TOKEN_SECRET;
 if (value && value.length>=32) return value;
 if (!demo) throw new Error('VILLAGE_TOKEN_SECRET must contain at least 32 characters.');
 if (globalSecrets.villageDemoKey) return globalSecrets.villageDemoKey;
 if (memoryPreview) return globalSecrets.villageDemoKey=randomBytes(48).toString('hex');
 const path=join(previewPath,'token-key');
 mkdirSync(previewPath,{recursive:true});
 try{writeFileSync(path,randomBytes(48).toString('hex'),{mode:0o600,flag:'wx'});}
 catch(error){if((error as NodeJS.ErrnoException).code!=='EEXIST')throw error;}
 return globalSecrets.villageDemoKey=readFileSync(path,'utf8');
}
export const hash=(value:string)=>createHash('sha256').update(value).digest('hex');
export const seal=(label:string,value:string)=>createHmac('sha256',secret()).update(label+':'+value).digest('base64url');
export function equals(a:string,b:string) {
 const aa=Buffer.from(a);const bb=Buffer.from(b);
 return aa.length===bb.length && timingSafeEqual(aa,bb);
}
export const managementToken=(key:string)=>seal('management',key);
export const attendanceToken=(id:string)=>id+'.'+seal('attendance',id);
export function readAttendance(value:string) {
 const [id,signature,extra]=value.split('.');
 return extra===undefined && /^[\da-f-]{36}$/i.test(id) && signature && equals(signature,seal('attendance',id)) ? id : null;
}
export function clientAddress(request:Request) {
 const trusted=process.env.VILLAGE_CLIENT_IP_HEADER||(process.env.VERCEL==='1'?'x-vercel-forwarded-for':null);
 return (trusted?request.headers.get(trusted)?.split(',').at(-1)||'shared':'shared').trim().slice(0,110);
}
export const rate=(request:Request,action:string,max:number)=>rpc<boolean>('village_rate_limit',{p_bucket:seal('rate',action+':'+clientAddress(request)),p_limit:max});
export function sameOrigin(request:Request) {
 const origin=request.headers.get('origin');
 if (!origin) return true;
 try {
  if (process.env.NEXT_PUBLIC_APP_URL) return new URL(origin).origin===new URL(process.env.NEXT_PUBLIC_APP_URL).origin;
  return new URL(origin).host===(request.headers.get('host') || new URL(request.url).host);
 } catch{return false;}
}
export async function staff() {
 if (demo) {await enableLocalStaff();return {id:localStaff,admin:true,locations:[] as string[]};}
 if (!supabase) return null;
 const token=(await cookies()).get('village_staff')?.value;
 if (!token) return null;
 const {data}=await supabase.auth.getUser(token);
 if (!data.user) return null;
 const role=await rpc<{admin:boolean;locations:string[]}>('village_role',{p_user:data.user.id});
 return role.admin || role.locations.length ? {id:data.user.id,...role} : null;
}
export function fail(error:unknown) {
 if (error instanceof BodyTooLarge) return Response.json({error:'That upload or request is too large.'},{status:413});
 if (error instanceof DatabaseError && error.code==='P0001') return Response.json({error:error.message},{status:409});
 console.error('Village request failed',error instanceof DatabaseError ? error.code : (error as Error)?.name);
 return Response.json({error:'We couldn’t finish that right now. Please try again.'},{status:503});
}
class BodyTooLarge extends Error {}
export async function limitedBody(request:Request,max:number) {
 if(Number(request.headers.get('content-length'))>max)throw new BodyTooLarge();
 if(!request.body)return Buffer.alloc(0);
 const reader=request.body.getReader(),chunks:Uint8Array[]=[];
 let size=0;
 try{
  for(;;){
   const part=await reader.read();
   if(part.done)break;
   size+=part.value.byteLength;
   if(size>max){await reader.cancel().catch(()=>{});throw new BodyTooLarge();}
   chunks.push(part.value);
  }
 }finally{reader.releaseLock();}
 return Buffer.concat(chunks,size);
}
export async function limitedJson(request:Request,max:number) {
 const body=await limitedBody(request,max);
 try{return JSON.parse(body.toString('utf8')) as unknown;}catch{return null;}
}
export function privateResponse(body:BodyInit,headers:Record<string,string>={}) {
 return new Response(body,{headers:{'Cache-Control':'private, no-store',...headers}});
}
export const validToken=(value:unknown):value is string => typeof value==='string' && /^[\w-]{43}$/.test(value);
export const uuidRE=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
