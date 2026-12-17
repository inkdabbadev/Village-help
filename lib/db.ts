import {createClient} from '@supabase/supabase-js';
import {readFile,mkdir,readdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import type {PGlite} from '@electric-sql/pglite';

export const configured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
export const demo = !configured && (process.env.NODE_ENV!=='production' || process.env.VILLAGE_DEMO==='1');
export const memoryPreview = process.env.VILLAGE_DEMO_MEMORY==='1';
export const previewPath = join(process.cwd(),'.village','demo');
export const bucket = 'village-private';
export const supabase = configured ? createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!,
 {auth:{persistSession:false,autoRefreshToken:false},global:{fetch:(url,init)=>fetch(url,{...init,cache:'no-store',signal:init?.signal ?? AbortSignal.timeout(18000)})}}) : null;

const globalDb = globalThis as typeof globalThis & { villageDb?: Promise<PGlite> };
let preparedLocalDb:Promise<PGlite>|undefined;

async function migrateLocalDb(db:PGlite) {
 const files = resolve('supabase/migrations');
 await db.transaction(async tx=>{
  await tx.exec('alter table if exists local_migrations rename to vh_local_migrations');
  await tx.exec('create table if not exists vh_local_migrations (name text primary key)');
 });
 const migrations=(await readdir(files,{withFileTypes:true}))
  .filter(entry=>entry.isFile()&&entry.name.endsWith('.sql')).map(entry=>entry.name).sort();
 for (const file of migrations) {
  await db.transaction(async tx=>{
   if ((await tx.query('select 1 from vh_local_migrations where name=$1',[file])).rows.length) return;
   const sql=(await readFile(join(files,file),'utf8')).replace(/^\uFEFF/,'');
   await tx.exec(sql);
   await tx.query('insert into vh_local_migrations values($1)',[file]);
  });
 }
 return db;
}

export async function localDb() {
 if (!demo) throw new Error('Booking database is not configured.');
 globalDb.villageDb ??= (async()=>{
  const {PGlite}=await import('@electric-sql/pglite');
  if (!memoryPreview) await mkdir(previewPath,{recursive:true});
  return new PGlite(memoryPreview ? undefined : join(previewPath,'pg'));
 })().catch(error=>{delete globalDb.villageDb;throw error;});
 preparedLocalDb ??= globalDb.villageDb.then(migrateLocalDb).catch(error=>{preparedLocalDb=undefined;throw error;});
 return preparedLocalDb;
}

export class DatabaseError extends Error {
 constructor(message:string,public code?:string){super(message);}
}
export async function rpc<T>(name:string,params:Record<string,unknown>={}):Promise<T> {
 if (supabase) {
  const {data,error}=await supabase.rpc(name,params);
  if (error) throw new DatabaseError(error.message,error.code);
  return data as T;
 }
 const db=await localDb();
 const args=Object.entries(params);
 try {
  const res=await db.query<{data:T}>('select '+name+'('+args.map(([key],i)=>key+'=> $'+(i+1)).join(',')+') as data',args.map(([,value])=>value));
  return res.rows[0]?.data as T;
 } catch(error) {
  const e=error as {message:string;code:string};
  throw new DatabaseError(e.message,e.code);
 }
}

export const localStaff = '3ce51b55-5912-492b-ba59-35e82b76d9e1';
export async function enableLocalStaff() {
 const db=await localDb();
 await db.query('insert into vh_admins values($1) on conflict do nothing',[localStaff]);
 await db.query('insert into vh_aftermove_super_admins values($1) on conflict do nothing',[localStaff]);
}

export async function filePath(id:string):Promise<string|null> {
 if (!supabase) return (await (await localDb()).query<{path:string}>('select path from vh_volunteer_photos where volunteer_id=$1',[id])).rows[0]?.path ?? null;
 const {data,error}=await supabase.from('vh_volunteer_photos').select('path').eq('volunteer_id',id).maybeSingle();
 if(error) throw error;
 return data?.path ?? null;
}

export async function download(path:string) {
 if (!supabase) return readFile(join(previewPath,'files',path));
 const {data,error}=await supabase.storage.from(bucket).download(path);
 if (error) throw error;
 return Buffer.from(await data.arrayBuffer());
}

export async function put(path:string,bytes:Buffer,type:string) {
 if (!supabase) {
  const {writeFile}=await import('node:fs/promises');
  const target=join(previewPath,'files',path);
  await mkdir(resolve(target,'..'),{recursive:true});
  await writeFile(target,bytes);
  return;
 }
 const {error}=await supabase.storage.from(bucket).upload(path,bytes,{contentType:type,upsert:true,cacheControl:'0'});
 if (error) throw error;
}

export async function remove(path:string) {
 if (!supabase) {
  const {rm}=await import('node:fs/promises');
  await rm(join(previewPath,'files',path),{force:true});
  return;
 }
 const {error}=await supabase.storage.from(bucket).remove([path]);
 if (error) throw error;
}

/* Empties a crew member's folder in storage, then drops the matching clean-up jobs.
   Listing the folder also catches files the database never heard about. */
export async function removeCrewFiles(id:string,known:string[]) {
 if (!/^[\da-f-]{36}$/i.test(id)) throw new Error('Invalid crew folder.');
 if (!supabase) {
  const {rm}=await import('node:fs/promises');
  await rm(join(previewPath,'files',id),{recursive:true,force:true});
  await (await localDb()).query("delete from vh_integration_outbox where kind='storage' and subject=any($1)",[known]);
  return;
 }
 const store=supabase.storage.from(bucket);
 const found=await Promise.all(['photos','cards'].map(async folder=>{
  const {data,error}=await store.list(id+'/'+folder,{limit:1000});
  if (error) throw error;
  return data.map(file=>id+'/'+folder+'/'+file.name);
 }));
 const paths=[...new Set([...known,...found.flat()])];
 if (!paths.length) return;
 const {error}=await store.remove(paths);
 if (error) throw error;
 const cleared=await supabase.from('vh_integration_outbox').delete().eq('kind','storage').in('subject',paths);
 if (cleared.error) throw cleared.error;
}
