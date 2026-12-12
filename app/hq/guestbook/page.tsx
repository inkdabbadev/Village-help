import Link from 'next/link';
import {notFound} from 'next/navigation';
import {rpc} from '@/lib/db';
import {staff} from '@/lib/security';
import type {GuestbookReview} from '@/lib/village-story';
import {GuestbookDesk} from '@/components/guestbook-desk';

export const dynamic='force-dynamic';
export const metadata={title:'Guestbook | Moving HQ',robots:{index:false,follow:false}};

export default async function GuestbookPage(){
 const actor=await staff();
 if(!actor?.admin)notFound();
 const notes=await rpc<GuestbookReview[]>('village_guestbook_review',{p_admin:actor.id,p_action:'read'});
 return <main className="wrap flow hq">
  <Link href="/hq" className="plain-link">Back to Moving HQ</Link>
  <h1>Guestbook</h1>
  <GuestbookDesk initial={notes}/>
 </main>;
}
