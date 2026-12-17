import type {Metadata} from 'next';
import {demo,rpc} from '@/lib/db';
import {staff} from '@/lib/security';
import {cloudEnabled,notificationEnabled,notificationTypes} from '@/lib/crew';
import {greenConfiguration,greenProblem} from '@/lib/green-api';
import {calendarReady,sheetsReady} from '@/lib/google-auth';
import type {Catalogue} from '@/lib/domain';
import type {HQData} from '@/lib/hq';
import {Dashboard,SignIn} from '@/components/dashboard';
export const metadata:Metadata={title:'Moving HQ | The Village Crew',robots:{index:false,follow:false}};
export const dynamic='force-dynamic';
export default async function HQ(){
 const actor=await staff();
 if(!actor)return <SignIn/>;
 const data=await rpc<HQData>('village_staff',{p_user:actor.id,p_search:null,p_booking:null});
 const all=await rpc<Catalogue>('village_catalogue');
 const health=actor.admin?{
  database:demo?'Local PostgreSQL preview':'Connected',
  storage:demo?'Local filesystem preview':'Private Supabase bucket configured',
  sheets:!demo&&sheetsReady()?'Configured · check connection':'Unconfigured',
  calendar:!demo&&calendarReady()?'Configured · check connection':'Unconfigured',
  whatsapp:!demo&&greenConfiguration()?'GREEN API configured':!demo&&cloudEnabled()?'Meta Cloud configured':(!demo&&greenProblem())||'Manual delivery',
 }:undefined;
 const catalogue={...all,demo};
 return <Dashboard initial={data} catalogue={catalogue} health={health} notifications={actor.admin&&!demo?notificationTypes.filter(notificationEnabled):[]}/>;
}
