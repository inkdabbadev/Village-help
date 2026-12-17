import type {Metadata} from 'next';
import '@fontsource/shrikhand/latin-400.css';
import '@fontsource/shrikhand/latin-ext-400.css';
import '@fontsource-variable/anek-latin/standard.css';
import '@fontsource/caveat/latin-500.css';
import '@fontsource/caveat/latin-700.css';
import './globals.css';
import './aftermove.css';
import './aftermove-stage.css';
import './village.css';
import './letter.css';
import './journey.css';
import './passport.css';
import './hq.css';
import './poster.css';
import {Masthead,Footer} from '@/components/brand';

export const metadata:Metadata={
 title:'The Great Bhuvi Move',
 description:'It takes a village to move a Bhuvi. A personal invitation to help me pack up one home and start another.'
};
// Browser extensions such as ColorZilla add attributes to the body before React loads.
export default function RootLayout({children}:{children:React.ReactNode}){
 return <html lang="en-IN" data-scroll-behavior="smooth"><body suppressHydrationWarning><Masthead/>{children}<Footer/></body></html>;
}
