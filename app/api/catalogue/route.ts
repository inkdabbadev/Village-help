import {demo,rpc} from '@/lib/db';
import {fail} from '@/lib/security';
import type {Catalogue} from '@/lib/domain';
export async function GET(){
 try {return Response.json({...await rpc<Catalogue>('village_catalogue'),demo},{headers:{'Cache-Control':'no-store'}});}
 catch(error){return fail(error);}
}
