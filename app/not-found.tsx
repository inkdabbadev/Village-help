import Link from 'next/link';
import {Boxu} from '@/components/brand';
export default function NotFound(){return <main className="wrap flow"><div className="boxu-note"><Boxu/></div><h1>THIS LINK GOT MISPLACED<span className="red">.</span></h1><p>Check the address, or head back to the mission board.</p><Link className="button red-button" href="/">Back to the village</Link></main>;}
