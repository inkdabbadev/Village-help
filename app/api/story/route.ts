import {rpc} from '@/lib/db';
import type {VillageStory} from '@/lib/village-story';

export async function GET(){
 try{
  return Response.json(await rpc<VillageStory>('village_story'),{headers:{'Cache-Control':'no-store'}});
 }catch{
  return Response.json({error:'The village board is taking a breather.'},{status:503});
 }
}
