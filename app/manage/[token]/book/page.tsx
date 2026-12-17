import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import {getCrew} from '@/lib/crew';
import {demo,rpc} from '@/lib/db';
import {validToken} from '@/lib/security';
import {Flow} from '@/components/registration';
import type {Catalogue} from '@/lib/domain';
export const dynamic='force-dynamic';
export const metadata:Metadata={title:'Add a booking | The Village Crew',robots:{index:false,follow:false}};
export default async function Page({params,searchParams}:{params:Promise<{token:string}>;searchParams:Promise<{mission?:string}>}){
 const {token}=await params;
 if(!validToken(token))notFound();
 const [crew,catalogue,query]=await Promise.all([getCrew(token),rpc<Catalogue>('village_catalogue'),searchParams]);
 if(!crew)notFound();
 const mission=catalogue.missions.find(item=>item.id===query.mission)?.id;
 return <Flow initial={{...catalogue,demo}} initialMission={mission} existing={crew} token={token}/>;
}
