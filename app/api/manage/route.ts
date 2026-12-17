import sharp from 'sharp';
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {after} from 'next/server';
import {getCrew} from '@/lib/crew';
import {demo,filePath,put,remove,rpc} from '@/lib/db';
import {sendCards} from '@/lib/providers';
import {fail,limitedBody,limitedJson,rate,sameOrigin,validToken} from '@/lib/security';

export const maxDuration=60;
export async function POST(request:Request) {
 const token=request.headers.get('authorization')?.replace(/^Bearer /,'');
 if (!sameOrigin(request) || !validToken(token)) return Response.json({error:'A private crew link is required.'},{status:403});
 try {
  if (!await rate(request,'manage',45)) return Response.json({error:'Try again in a few minutes.'},{status:429});
  const crew=await getCrew(token);
  if (!crew) return Response.json({error:'This crew link is unavailable.'},{status:404});
  const oldPhoto=demo&&crew.photo?await filePath(crew.id):null;
  const kind=request.headers.get('content-type')||'';
  if (kind.startsWith('multipart/form-data')) {
   const bytes=await limitedBody(request,2_200_000);
   const data=await new Response(new Uint8Array(bytes),{headers:{'Content-Type':kind}}).formData().catch(()=>null);
   const file=data?.get('photo');
   if (!(file instanceof File) || file.size>2_000_000 || !['image/jpeg','image/png','image/webp'].includes(file.type)) return Response.json({error:'Choose a JPG, PNG or WebP photo under 2 MB.'},{status:400});
   let image:Buffer;
   try {
    const input=sharp(Buffer.from(await file.arrayBuffer()),{limitInputPixels:20_000_000,animated:false});
    const meta=await input.metadata();
    if (!meta.format || !['jpeg','png','webp'].includes(meta.format)) throw new Error('format');
    image=await input.autoOrient().resize(1024,1024,{fit:'inside',withoutEnlargement:true}).flatten({background:'#fff3d9'}).jpeg({quality:83}).toBuffer();
   } catch {return Response.json({error:'That picture could not be decoded. Try another JPG, PNG or WebP.'},{status:400});}
   const path=crew.id+'/photos/'+randomUUID()+'.jpg';
   await put(path,image,'image/jpeg');
   if (!await rpc<boolean>('village_photo_commit',{p_id:crew.id,p_path:path,p_share:data?.get('share')==='1'})) return Response.json({error:'This crew membership is unavailable.'},{status:409});
   if(oldPhoto)await remove(oldPhoto);
   if(!demo)after(()=>sendCards());
  } else {
   const body=z.object({action:z.enum(['photo','delete','consent']),value:z.boolean().optional()}).safeParse(await limitedJson(request,1600));
   if (!body.success) return Response.json({error:'Choose a valid profile action.'},{status:400});
   await rpc('village_privacy',{p_actor:'volunteer',p_id:crew.id,p_action:body.data.action,p_value:body.data.value??null});
   if(oldPhoto&&body.data.action!=='consent')await remove(oldPhoto);
  }
  return Response.json({crew:await getCrew(token)},{headers:{'Cache-Control':'no-store'}});
 }catch(error){return fail(error);}
}
