import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import {getCrew} from '@/lib/crew';
import {demo} from '@/lib/db';
import {validToken} from '@/lib/security';
import {PassPanel} from '@/components/pass-panel';
export const dynamic='force-dynamic';
export const metadata:Metadata={title:'Private schedule | The Village Crew',robots:{index:false,follow:false}};
export default async function Page({params}:{params:Promise<{token:string}>}){
 const {token}=await params;
 if(!validToken(token))notFound();
 const crew=await getCrew(token);
 if(!crew)notFound();
 return <main className="wrap flow village-journey"><PassPanel key={crew.id} crew={crew} token={token} demo={demo} owner={process.env.OWNER_WHATSAPP_NUMBER}/></main>;
}
