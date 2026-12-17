import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {parse,type Font} from 'opentype.js';

/* Card images draw their words as outlines, so they look the same on every server.
   Each face is a chain: characters missing from one file are taken from the next. */
const chains={
 show:['shrikhand-latin-400-normal.woff','shrikhand-latin-ext-400-normal.woff','BarlowCondensed-ExtraBold.otf'],
 bold:['anek-latin-latin-800-normal.woff','anek-latin-latin-ext-800-normal.woff','BarlowCondensed-ExtraBold.otf'],
 text:['anek-latin-latin-600-normal.woff','anek-latin-latin-ext-600-normal.woff','BarlowCondensed-ExtraBold.otf']
};
export type Face=keyof typeof chains;
const files=new Map<string,Promise<Font>>();
function font(name:string){
 let file=files.get(name);
 if(!file){
  file=readFile(join(process.cwd(),'public/fonts',name)).then(buffer=>parse(Uint8Array.from(buffer).buffer));
  file.catch(()=>files.delete(name));files.set(name,file);
 }
 return file;
}
export type Line={face?:Face;x:number;y:number;size:number;max:number;fill:string;align?:'left'|'right'|'center'};
export async function loadLettering(){
 const faces=Object.fromEntries(await Promise.all(Object.entries(chains).map(async([face,names])=>[face,await Promise.all(names.map(font))]))) as Record<Face,Font[]>;
 /* One line of text as an SVG path. It shrinks to fit the width it is given. */
 return (text:string,{face='bold',x,y,size,max,fill,align='left'}:Line)=>{
  const runs:{font:Font;text:string}[]=[];
  for(const char of text.normalize('NFC')){
   const match=faces[face].find(f=>f.charToGlyphIndex(char)>0)||faces[face][0],last=runs.at(-1);
   if(last?.font===match)last.text+=char;else runs.push({font:match,text:char});
  }
  const natural=runs.reduce((sum,run)=>sum+run.font.getAdvanceWidth(run.text,size),0);
  const fit=natural>max?size*max/natural:size,width=natural*fit/size;
  let pen=align==='left'?x:align==='right'?x-width:x-width/2,data='';
  for(const run of runs){data+=run.font.getPath(run.text,pen,y,fit).toPathData(1);pen+=run.font.getAdvanceWidth(run.text,fit);}
  return '<path fill="'+fill+'" d="'+data+'"/>';
 };
}
