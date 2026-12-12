import {Home} from '@/components/home';
import {demo,rpc} from '@/lib/db';
import type {Catalogue} from '@/lib/domain';
import type {VillageStory} from '@/lib/village-story';
export const dynamic='force-dynamic';
export default async function Page(){
 const [catalogue,story]=await Promise.allSettled([
  rpc<Catalogue>('village_catalogue'),
  rpc<VillageStory>('village_story')
 ]);
 return <Home initial={catalogue.status==='fulfilled'?{...catalogue.value,demo}:null} initialStory={story.status==='fulfilled'?story.value:null}/>;
}
