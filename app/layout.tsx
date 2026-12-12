import type {Metadata} from 'next';
import '@fontsource/barlow-condensed/latin-700.css';
import '@fontsource/barlow-condensed/latin-800.css';
import '@fontsource/barlow-condensed/latin-900.css';
import '@fontsource/dm-sans/latin-400.css';
import '@fontsource/dm-sans/latin-500.css';
import '@fontsource/dm-sans/latin-700.css';
import '@fontsource/ibm-plex-mono/latin-500.css';
import '@fontsource-variable/fraunces';
import '@fontsource/caveat/latin-700.css';
import './globals.css';
import './village.css';
import {Masthead,Footer} from '@/components/brand';

export const metadata:Metadata={
 title:'The Great Bhuvi Move',
 description:'It takes a village to move a Bhuvi. A personal invitation to help me pack up one home and start another.'
};
export default function RootLayout({children}:{children:React.ReactNode}){
 return <html lang="en-IN" data-scroll-behavior="smooth"><body><Masthead/>{children}<Footer/></body></html>;
}
