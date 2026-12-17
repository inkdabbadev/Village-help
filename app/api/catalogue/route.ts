import {demo,rpc} from '@/lib/db';
import {whatsappEnabled} from '@/lib/crew';
import {fail} from '@/lib/security';
import type {Catalogue} from '@/lib/domain';
export async function GET(){
 try {return Response.json({...await rpc<Catalogue>('village_catalogue'),demo,sendsCard:!demo&&whatsappEnabled()},{headers:{'Cache-Control':'no-store'}});}
 catch(error){return fail(error);}
}
