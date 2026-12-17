import {readdir,readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

/* Stands in for Supabase and GREEN API at the network edge, so the real sending code runs but nothing leaves the machine. */
export const settings={
 NEXT_PUBLIC_SUPABASE_URL:'https://fake.supabase.co',NEXT_PUBLIC_SUPABASE_ANON_KEY:'fake-public-key',SUPABASE_SERVICE_ROLE_KEY:'fake-service-key',
 NEXT_PUBLIC_APP_URL:'https://village.example',VILLAGE_TOKEN_SECRET:'local-fake-cloud-secret-do-not-deploy',
 WHATSAPP_DELIVERY_MODE:'green',GREEN_API_URL:'https://7103.api.green-api.com',GREEN_API_MEDIA_URL:'https://7103.media.green-api.com',
 GREEN_API_INSTANCE_ID:'7103000001',GREEN_API_INSTANCE_TOKEN:'fake-token',GREEN_API_WEBHOOK_TOKEN:'fake-webhook-token'
};
export type Sent={operation:string;chatId:string;caption:string;name?:string;image?:Buffer};

export async function fakeCloud(){
 const db=new PGlite(),sent:Sent[]=[],files=new Map<string,Buffer>(),provider={status:200};
 for(const file of (await readdir('supabase/migrations')).filter(f=>f.endsWith('.sql')).sort())await db.exec((await readFile('supabase/migrations/'+file,'utf8')).replace(/^﻿/,''));
 const sets=new Set((await db.query<{proname:string}>('select proname from pg_proc where proretset')).rows.map(r=>r.proname));
 const reply=(data:unknown,status=200)=>new Response(data===undefined?null:JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});

 async function rest(url:URL,method:string,headers:Headers,body:string){
  const name=url.pathname.replace('/rest/v1/','');
  const input=body?JSON.parse(body):{};
  if(name.startsWith('rpc/')){
   const fn=name.slice(4),keys=Object.keys(input),args=keys.map((key,i)=>key+'=>$'+(i+1)).join(',');
   if(sets.has(fn))return reply((await db.query(`select * from ${fn}(${args})`,Object.values(input))).rows);
   return reply((await db.query<{data:unknown}>(`select ${fn}(${args}) as data`,Object.values(input))).rows[0].data);
  }
  const filters=[...url.searchParams].filter(([,value])=>value.startsWith('eq.'));
  const set=method==='PATCH'?Object.keys(input):[];
  const where=filters.map(([column],i)=>`"${column}"::text=$${set.length+i+1}`).join(' and ')||'true';
  const values=[...set.map(key=>input[key]),...filters.map(([,value])=>value.slice(3))];
  if(!['GET','PATCH'].includes(method))throw new Error('Fake Supabase: '+method+' '+name);
  const {rows}=await db.query(method==='PATCH'
   ?`update "${name}" set ${set.map((key,i)=>`"${key}"=$${i+1}`).join(',')} where ${where} returning *`:`select * from "${name}" where ${where}`,values);
  if(headers.get('accept')?.includes('pgrst.object'))return rows.length===1?reply(rows[0]):reply({code:'PGRST116',details:rows.length+' rows',message:'Not one row'},406);
  return reply(rows);
 }

 async function fetch(input:RequestInfo|URL,init?:RequestInit):Promise<Response|null>{
  const request=new Request(input,init),url=new URL(request.url);
  if(url.hostname.endsWith('.green-api.com')){
   const operation=url.pathname.split('/')[2];
   if(provider.status!==200)return reply({},provider.status);
   if(operation==='sendFileByUpload'){
    const form=await request.formData(),file=form.get('file') as File;
    sent.push({operation,chatId:String(form.get('chatId')),caption:String(form.get('caption')),name:file.name,image:Buffer.from(await file.arrayBuffer())});
   }else{const body=await request.json();sent.push({operation,chatId:body.chatId,caption:body.message});}
   return reply({idMessage:'MSG'+sent.length});
  }
  if(url.hostname!=='fake.supabase.co')return null;
  if(url.pathname.startsWith('/storage/v1/object/')){
   const path=decodeURIComponent(url.pathname.split('/village-private/')[1]||'');
   if(request.method==='GET'){const file=files.get(path);return file?new Response(new Uint8Array(file)):reply({message:'Not found'},404);}
   if(request.method!=='POST'&&request.method!=='PUT')return reply([]);
   const form=request.headers.get('content-type')?.startsWith('multipart/')?await request.formData():null;
   const part=form&&[...form.values()].find(value=>value instanceof File);
   files.set(path,Buffer.from(await (part||request).arrayBuffer()));
   return reply({Key:path,Id:path});
  }
  try{return await rest(url,request.method,request.headers,await request.text());}
  catch(error){const {message,code}=error as {message:string;code:string};return reply({message,code:code||'XX000'},400);}
 }
 return {db,sent,files,provider,fetch};
}
