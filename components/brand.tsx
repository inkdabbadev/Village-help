import Link from 'next/link';
import {ArrowUpRight, PackageOpen, Heart, Star} from 'lucide-react';
import {SignCloud} from './poster';

export function Boxu({className='',happy=false}:{className?:string;happy?:boolean}){
 return <svg className={'boxu '+className} viewBox="0 0 246 246" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
 <path d="M18 68 115 37l109 30-12 128-92 29-89-27L18 68Z" fill="#d5a46b" stroke="#292821" strokeWidth="8" strokeLinejoin="round"/>
 <path d="m18 68 97-31 109 30-104 32L18 68Z" fill="#fff3d9" stroke="#292821" strokeWidth="8" strokeLinejoin="round"/>
 <path d="m95 44 102 31-23 8L73 51l22-7Z" fill="#c43d30"/>
 <path d="M120 99v125M34 141l-19 13m199-10 20-16" stroke="#292821" strokeWidth="8" strokeLinecap="round"/>
 <path d={happy?'M55 139q6-10 12 0m14 3q6-10 12 0m-34 19q14 18 29 3':'M62 131v7m24 1v7m-28 14q13 18 27 4'} stroke="#292821" strokeWidth="8" strokeLinecap="round"/>
 <path d="m177 135 19-7m-20 20 18-7" stroke="#c43d30" strokeWidth="5" strokeLinecap="round"/>
 </svg>;
}

export function Masthead(){
 return <header className="masthead"><div className="wrap mast-inner">
 <Link href="/" className="wordmark"><SignCloud/><span className="brand-icon"><PackageOpen size={22} strokeWidth={2.4}/></span><span><span className="word-the">The</span> Village Crew<span className="red">.</span></span></Link>
 <nav aria-label="Main navigation"><Link href="/#letter">The letter</Link><Link href="/#missions">The crew</Link><Link className="nav-hq" href="/hq">Moving HQ <ArrowUpRight size={14}/></Link></nav>
 </div></header>;
}
export function Footer(){
 return <footer className="foot"><div className="wrap foot-inner"><span className="foot-mark"><Star size={16} fill="currentColor"/> The Village Crew.</span><Boxu happy className="foot-boxu"/><span>Made for friends, with <Heart size={14} fill="currentColor"/> and packing tape.</span><Link href="/hq">Moving HQ <ArrowUpRight size={15}/></Link></div></footer>;
}
