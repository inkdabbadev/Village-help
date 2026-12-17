import {Home} from '@/components/home';
import {demo,rpc} from '@/lib/db';
import {whatsappEnabled} from '@/lib/crew';
import type {Catalogue} from '@/lib/domain';
import type {VillageStory} from '@/lib/village-story';
import {referralPattern} from '@/lib/aftermove';
export const dynamic='force-dynamic';
export default async function Page({searchParams}:{searchParams:Promise<{ref?:string|string[]}>}){
 const [catalogue,story,query]=await Promise.allSettled([
  rpc<Catalogue>('village_catalogue'),
  rpc<VillageStory>('village_story'),
  searchParams
 ]);
 const ref=query.status==='fulfilled'?query.value.ref:undefined;
 const referral=typeof ref==='string'&&referralPattern.test(ref)?ref.toUpperCase():undefined;
 return <Home initial={catalogue.status==='fulfilled'?{...catalogue.value,demo,sendsCard:!demo&&whatsappEnabled()}:null} initialStory={story.status==='fulfilled'?story.value:null} referral={referral}/>;
}
