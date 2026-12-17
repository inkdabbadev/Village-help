import Link from 'next/link';
import {notFound} from 'next/navigation';
import {AftermoveDesk} from '@/components/aftermove-desk';
import type {AftermoveHQ} from '@/lib/aftermove';
import {rpc} from '@/lib/db';
import {staff} from '@/lib/security';

export const dynamic='force-dynamic';
export const metadata={title:'Aftermove | Moving HQ',robots:{index:false,follow:false}};

export default async function AftermovePage(){
 const actor=await staff();
 if(!actor?.admin)notFound();
 const initial=await rpc<AftermoveHQ>('village_aftermove_admin',{p_admin:actor.id,p_action:'read'});
 return <main className="wrap flow hq aftermove-desk">
  <Link href="/hq" className="plain-link">Back to Moving HQ</Link>
  <h1>The Aftermove</h1>
  <AftermoveDesk initial={initial}/>
 </main>;
}
