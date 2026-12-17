import {
 AmbientLight,BackSide,BufferAttribute,BufferGeometry,CanvasTexture,DirectionalLight,DoubleSide,FrontSide,Group,Mesh,
 MeshLambertMaterial,MeshPhongMaterial,PCFShadowMap,PerspectiveCamera,PlaneGeometry,Scene,ShadowMaterial,Shape,ShapeGeometry,
 SRGBColorSpace,WebGLRenderer,type Material,type Texture
} from 'three';
import {envelopeArt as art} from './envelope-art';

/*
 World units are CSS pixels and z = 0 projects 1:1, so the finished sheet lands exactly
 on the real HTML letter underneath. Every frame is a pure function of one clock, which
 lets "Put it back" simply run the same clock the other way.
*/
const distance=2200;
const clamp=(value:number,low=0,high=1)=>Math.min(high,Math.max(low,value));
const span=(time:number,from:number,to:number)=>clamp((time-from)/(to-from));
const ease=(x:number)=>x<.5?4*x*x*x:1-Math.pow(-2*x+2,3)/2;
const easeOut=(x:number)=>1-Math.pow(1-x,3);
const mix=(a:number,b:number,x:number)=>a+(b-a)*x;
/* A C6 envelope, the size a single card of writing paper slides into without a fold. */
const envelopeRatio=.7;
const kraft=art.kraft,flapColor='#f3dfb6',liningColor='#b7301f',sheetColor='#fffaf0';
/* Half the width of a flap with a softly rounded tip, v of the way from its fold to the tip. */
const flapHalf=(v:number)=>1-v+.13*Math.sqrt(Math.max(0,1-v))*v;

function surface(width:number,height:number,ratio:number,paint:(ctx:CanvasRenderingContext2D)=>void){
 const canvas=document.createElement('canvas');
 canvas.width=Math.max(1,Math.round(width*ratio));canvas.height=Math.max(1,Math.round(height*ratio));
 const ctx=canvas.getContext('2d')!;
 ctx.scale(canvas.width/width,canvas.height/height);
 paint(ctx);
 return canvas;
}
function asTexture(canvas:HTMLCanvasElement,anisotropy:number){
 const texture=new CanvasTexture(canvas);
 texture.colorSpace=SRGBColorSpace;texture.anisotropy=anisotropy;
 return texture;
}
/* The same weave, at the same size, as --linen in globals.css. */
function paper(ctx:CanvasRenderingContext2D,width:number,height:number,color:string,linen:HTMLImageElement){
 ctx.fillStyle=color;ctx.fillRect(0,0,width,height);
 const weave=linen.naturalWidth?ctx.createPattern(linen,'repeat'):null;if(!weave)return;
 weave.setTransform(new DOMMatrix().scale(320/linen.naturalWidth));
 ctx.fillStyle=weave;ctx.fillRect(0,0,width,height);
}

/* Copies the laid-out letter word by word, so canvas and HTML share every line break. */
function paintSheet(article:HTMLElement,ratio:number,linen:HTMLImageElement){
 const box=article.getBoundingClientRect(),width=article.offsetWidth,height=article.offsetHeight;
 return surface(width,height,ratio,ctx=>{
  paper(ctx,width,height,sheetColor,linen);
  const walker=document.createTreeWalker(article,NodeFilter.SHOW_TEXT);
  const range=document.createRange();
  for(let node=walker.nextNode();node;node=walker.nextNode()){
   const parent=node.parentElement!,text=node.textContent||'',look=getComputedStyle(parent);
   ctx.font=`${look.fontWeight} ${look.fontSize} ${look.fontFamily}`;
   ctx.fillStyle=look.color;ctx.textBaseline='alphabetic';
   for(const word of text.matchAll(/\S+/g)){
    range.setStart(node,word.index);range.setEnd(node,word.index+word[0].length);
    const rect=range.getBoundingClientRect(),metrics=ctx.measureText(word[0]);
    const ascent=metrics.fontBoundingBoxAscent,descent=metrics.fontBoundingBoxDescent;
    ctx.fillText(word[0],rect.left-box.left,rect.top-box.top+(rect.height-ascent-descent)/2+ascent);
   }
  }
 });
}

/* A flap of paper described only by its bend angle along its length. Its print lies flat, whatever the outline. */
class Ribbon{
 geometry=new BufferGeometry();
 private position:BufferAttribute;
 constructor(public stations:number[],private columns:number,length:number,private half:(s:number)=>number){
  const rows=stations.length,uv=new Float32Array(rows*columns*2),index:number[]=[];
  this.position=new BufferAttribute(new Float32Array(rows*columns*3),3);
  for(let r=0;r<rows;r++)for(let c=0;c<columns;c++){
   uv[(r*columns+c)*2]=.5+(c/(columns-1)-.5)*half(stations[r])/half(0);uv[(r*columns+c)*2+1]=1-stations[r]/length;
   if(r<rows-1&&c<columns-1){const i=r*columns+c;index.push(i,i+columns,i+1,i+1,i+columns,i+columns+1);}
  }
  this.geometry.setAttribute('position',this.position);
  this.geometry.setAttribute('uv',new BufferAttribute(uv,2));
  this.geometry.setIndex(index);
 }
 shape(angle:(s:number)=>number){
  const {stations,columns,position,half}=this,profile:{y:number;z:number;a:number}[]=[];
  let y=0,z=0;
  for(let r=0;r<stations.length;r++){
   const a=angle(stations[r]);
   if(r){const step=stations[r]-stations[r-1],middle=(a+profile[r-1].a)/2;y-=Math.cos(middle)*step;z+=Math.sin(middle)*step;}
   profile.push({y,z,a});
   const width=half(stations[r]);
   for(let c=0;c<columns;c++){
    const across=c/(columns-1)*2-1;
    position.setXYZ(r*columns+c,across*width,y,z);
   }
  }
  position.needsUpdate=true;
  this.geometry.computeVertexNormals();
  return profile;
 }
}

/* One uncut sheet. Each frame says how far every point of it lifts off the desk. */
class Sheet{
 geometry:PlaneGeometry;
 constructor(public width:number,public height:number,private rows=Math.min(110,Math.round(height/10)),private columns=20){
  this.geometry=new PlaneGeometry(width,height,columns,rows);
 }
 /* lift(across,s): across runs -1 to 1, s is pixels from the top. Nothing below floor has left the envelope yet. */
 shape(lift:(across:number,s:number)=>number,floor:number){
  const position=this.geometry.getAttribute('position');
  for(let r=0;r<=this.rows;r++){
   const s=this.height*r/this.rows,y=Math.max(-s,floor);
   for(let c=0;c<=this.columns;c++){
    const across=c/this.columns*2-1;
    position.setXYZ(r*(this.columns+1)+c,across*this.width/2,y,lift(across,-y));
   }
  }
  // Texture follows the paper, so the hidden part simply isn't drawn.
  const uv=this.geometry.getAttribute('uv');
  for(let r=0;r<=this.rows;r++){const v=1+Math.max(-this.height*r/this.rows,floor)/this.height;for(let c=0;c<=this.columns;c++)uv.setY(r*(this.columns+1)+c,v);}
  position.needsUpdate=true;uv.needsUpdate=true;
  this.geometry.computeVertexNormals();
 }
}

/* Signed distance to a heart one unit tall, standing on its point at the origin. */
const waxHeart=(px:number,y:number)=>{
 const x=Math.abs(px);
 if(x+y>1)return Math.hypot(x-.25,y-.75)-Math.SQRT2/4;
 const m=.5*Math.max(x+y,0);
 return Math.min(Math.hypot(x,y-1),Math.hypot(x-m,y-m))*Math.sign(x-y);
};
function sealGeometry(radius:number){
 const rings=60,around=128,points:number[]=[],index:number[]=[];
 for(let r=0;r<=rings;r++)for(let k=0;k<around;k++){
  const turn=k/around*Math.PI*2,f=r/rings;
  const edge=radius*(1+.055*Math.sin(turn*3+.8)+.035*Math.sin(turn*5+2)+.02*Math.sin(turn*9));
  const x=Math.cos(turn)*f*edge,y=Math.sin(turn)*f*edge;
  const rim=f>.8?Math.sqrt(Math.max(0,1-((f-.8)/.2)**2)):1;
  const dish=1-clamp((.8-f)/.09);
  const scale=radius*.92;
  const heart=easeOut(clamp(-waxHeart(x/scale,y/scale+.52)*7));
  points.push(x,y,rim*(radius*.15+dish*radius*.11+heart*radius*.13));
  if(r<rings){const i=r*around+k,j=r*around+(k+1)%around;index.push(i,i+around,j,j,i+around,j+around);}
 }
 // A flat back, for when the open flap shows the wax from behind.
 const back=points.length/3,rim=rings*around*3;
 for(let k=0;k<around;k++){points.push(points[rim+k*3],points[rim+k*3+1],0);index.push(back+around,back+(k+1)%around,back+k);}
 points.push(0,0,0);
 const geometry=new BufferGeometry();
 geometry.setAttribute('position',new BufferAttribute(new Float32Array(points),3));
 geometry.setIndex(index);geometry.computeVertexNormals();
 return geometry;
}

type Slot={x:number;y:number;width:number};

export class LetterScene{
 private renderer:WebGLRenderer;
 private scene=new Scene();
 private camera=new PerspectiveCamera(30,1,200,5000);
 private light=new DirectionalLight('#ffffff',Math.PI*.64);
 private envelope=new Group();
 private flap?:Ribbon;private seal?:Mesh;
 private sheet?:Sheet;private sheetGroup?:Group;
 private parts:{dispose():void}[]=[];private sheetParts:{dispose():void}[]=[];
 private width=1;private closed=1;private height=1;private ratio=1;
 private slot:Slot={x:0,y:0,width:400};
 private letter={width:700,height:1000,top:0,x:0,scale:.5,long:false};
 private thickness=5;
 private tilt={x:0,y:0,tx:0,ty:0,lift:0,tl:0};
 duration=5;

 constructor(canvas:HTMLCanvasElement,private stamp:HTMLImageElement,private linen:HTMLImageElement){
  this.renderer=new WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'high-performance'});
  this.renderer.shadowMap.enabled=true;this.renderer.shadowMap.type=PCFShadowMap;
  this.renderer.setClearColor(0,0);
  // Facing the reader, light and ambient add up to exactly the paper's own colour.
  this.scene.add(new AmbientLight('#ffffff',Math.PI*.4982));
  this.light.castShadow=true;this.light.shadow.mapSize.set(2048,2048);
  this.light.shadow.bias=-.003;this.light.shadow.normalBias=1.2;this.light.shadow.radius=8;this.light.shadow.intensity=.75;
  this.scene.add(this.light,this.light.target,this.envelope);
 }

 private add(parent:Group,geometry:BufferGeometry,material:Material,list:{dispose():void}[],cast=true){
  const mesh=new Mesh(geometry,material);
  mesh.castShadow=cast;mesh.receiveShadow=true;parent.add(mesh);list.push(geometry,material);
  return mesh;
 }

 /* Called on mount and on resize while the envelope is closed. */
 layout(width:number,closed:number,slot:Slot,page:{height:number;width:number}){
  this.width=width;this.closed=closed;this.slot=slot;
  this.ratio=Math.min(window.devicePixelRatio||1,width<700?2:1.75);
  this.camera.fov=2*Math.atan(closed/2/distance)*180/Math.PI;
  this.camera.aspect=width/closed;this.camera.position.set(0,0,distance);
  this.measure(page.width,page.height);
  this.extend(closed);
  this.buildEnvelope();
 }
 private measure(width:number,height:number){
  const w=this.slot.width,h=w*envelopeRatio,fits=Math.min(w*.9/width,h*.88/height);
  // Too tall to fit: the envelope is drawn down off the sheet instead, like a sleeve.
  const long=height*w*.86/width>h*1.3;
  Object.assign(this.letter,{width,height,long,scale:long?w*.86/width:fits});
  this.duration=long?4.9:4.35;
 }
 /* The section grows when the letter opens. Extending the view keeps the vanishing point still. */
 extend(height:number){
  this.height=height;
  this.renderer.setPixelRatio(Math.min(this.ratio,4096/height));
  // The picture carries its own size, so it is never stretched when the page around it grows.
  this.renderer.setSize(this.width,height);
  this.camera.setViewOffset(this.width,this.closed,0,0,this.width,height);
  const reach=Math.max(this.width,height)*.62,middle=(this.closed-height)/2;
  this.light.target.position.set(0,middle,0);
  this.light.position.set(-.45*1500,middle+.65*1500,1500);
  Object.assign(this.light.shadow.camera,{left:-reach,right:reach,top:reach,bottom:-reach,near:200,far:3600});
  this.light.shadow.camera.updateProjectionMatrix();
 }

 private buildEnvelope(){
  this.parts.forEach(part=>part.dispose());this.parts=[];this.envelope.clear();
  const w=this.slot.width,h=w*envelopeRatio,ratio=Math.min(3,this.ratio*1.5),sharp=this.renderer.capabilities.getMaxAnisotropy();
  const deep=this.thickness,parts=this.parts;
  const texture=(width:number,height:number,paint:(ctx:CanvasRenderingContext2D)=>void)=>{const map=asTexture(surface(width,height,ratio,paint),sharp);parts.push(map);return map;};
  const matte=(map:Texture,side:typeof FrontSide|typeof BackSide|typeof DoubleSide=FrontSide)=>new MeshLambertMaterial({map,side});

  const front=texture(w,h,ctx=>this.paintAddress(ctx,w,h));
  const address=this.add(this.envelope,new PlaneGeometry(w,h),matte(front),parts);
  address.rotation.y=Math.PI;address.position.z=-1;

  // Lining: one plain sheet of red paper, glued in with an even margin all the way round.
  const reach=h*.66,margin=w*.034,side=margin*w/2/reach;
  const lining=texture(w,h,ctx=>{
   paper(ctx,w,h,flapColor,this.linen);
   ctx.save();ctx.beginPath();ctx.rect(side,0,w-side*2,h);ctx.clip();paper(ctx,w,h,liningColor,this.linen);ctx.restore();
   const g=ctx.createLinearGradient(0,0,0,h*.5);g.addColorStop(0,'rgba(58,10,4,.12)');g.addColorStop(1,'rgba(58,10,4,.5)');
   ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
  });
  this.add(this.envelope,new PlaneGeometry(w,h),matte(lining),parts,false);

  const body=texture(w,h,ctx=>{
   paper(ctx,w,h,kraft,this.linen);
   for(const side of [0,1]){
    const g=ctx.createLinearGradient(side?w:0,0,side?w*.5:w*.5,0);
    g.addColorStop(0,'rgba(96,60,22,.1)');g.addColorStop(1,'rgba(96,60,22,.24)');
    ctx.fillStyle=g;ctx.beginPath();ctx.moveTo(side?w:0,0);ctx.lineTo(w/2,h*.56);ctx.lineTo(side?w:0,h);ctx.fill();
   }
   const g=ctx.createLinearGradient(0,h*.45,0,h);g.addColorStop(0,'rgba(255,248,224,.35)');g.addColorStop(1,'rgba(120,80,34,.06)');
   ctx.fillStyle=g;ctx.beginPath();ctx.moveTo(0,h);ctx.lineTo(w/2,h*.46);ctx.lineTo(w,h);ctx.fill();
  });
  const face=(points:[number,number][],z:number)=>{
   const shape=new Shape();points.forEach(([x,y],i)=>i?shape.lineTo(x,y):shape.moveTo(x,y));
   const geometry=new ShapeGeometry(shape),position=geometry.getAttribute('position'),uv=new Float32Array(position.count*2);
   for(let i=0;i<position.count;i++){uv[i*2]=position.getX(i)/w+.5;uv[i*2+1]=position.getY(i)/h+.5;}
   geometry.setAttribute('uv',new BufferAttribute(uv,2));
   this.add(this.envelope,geometry,matte(body),parts).position.z=z;
  };
  const nose=(tip:number,base:number,soft:number)=>Array.from({length:13},(_,i)=>{const k=(i-6)/6;return [k*soft,tip-Math.abs(k)**1.7*soft*(tip-base)/(w/2)] as [number,number];});
  face([[-w/2,h/2],[-w/2,-h/2],[w*.03,-h/2],[w*.03,-h*.02]],deep+2);
  face([[w/2,h/2],[-w*.03,-h*.02],[-w*.03,-h/2],[w/2,-h/2]],deep+2.6);
  face([[w/2,-h/2],...nose(h*.04,-h/2,w*.05).reverse(),[-w/2,-h/2]],deep+5);

  // Closed edges, so the lining never shows through the sides.
  for(const [width,x,y,turn] of [[h,-w/2,0,-Math.PI/2],[h,w/2,0,Math.PI/2],[w,0,-h/2,0]] as const){
   const edge=this.add(this.envelope,new PlaneGeometry(turn?deep+6:width,turn?width:deep+6),new MeshLambertMaterial({color:'#e2c690',side:DoubleSide}),parts,false);
   edge.position.set(x,y,(deep+4)/2);edge.rotation.set(turn?0:Math.PI/2,turn,0);
  }
  // Stations crowd towards the tip, which keeps its rounding smooth.
  const stations=Array.from({length:49},(_,i)=>reach*(1-(1-i/48)**1.5));
  this.flap=new Ribbon(stations,17,reach,s=>w/2*flapHalf(s/reach));
  const outside=texture(w,reach,ctx=>{
   paper(ctx,w,reach,flapColor,this.linen);
   const g=ctx.createLinearGradient(0,0,0,reach);g.addColorStop(0,'rgba(120,80,34,.16)');g.addColorStop(.12,'rgba(255,248,224,.25)');g.addColorStop(1,'rgba(120,80,34,.08)');
   ctx.fillStyle=g;ctx.fillRect(0,0,w,reach);
  });
  const inner=texture(w,reach,ctx=>{
   paper(ctx,w,reach,flapColor,this.linen);
   const end=reach-margin*1.5,edge=Array.from({length:61},(_,i)=>{const v=1-(1-i/60)**1.5;return [(w/2-side)*flapHalf(v),end*v];});
   ctx.save();ctx.beginPath();
   edge.forEach(([x,y])=>ctx.lineTo(w/2+x,y));edge.reverse().forEach(([x,y])=>ctx.lineTo(w/2-x,y));
   ctx.closePath();ctx.clip();paper(ctx,w,reach,liningColor,this.linen);
   const g=ctx.createLinearGradient(0,0,0,reach*.5);g.addColorStop(0,'rgba(58,10,4,.12)');g.addColorStop(1,'rgba(58,10,4,0)');
   ctx.fillStyle=g;ctx.fillRect(0,0,w,reach);ctx.restore();
  });
  this.add(this.envelope,this.flap.geometry,matte(outside),parts);
  this.add(this.envelope,this.flap.geometry,matte(inner,BackSide),parts,false);

  const radius=w*.078;
  this.seal=this.add(this.envelope,sealGeometry(radius),new MeshPhongMaterial({color:'#b02a1f',specular:'#8a4a3c',shininess:34}),parts);
  const desk=new Mesh(new PlaneGeometry(6000,6000),new ShadowMaterial({color:'#060c1c',opacity:.52}));
  desk.position.z=-44;desk.receiveShadow=true;desk.name='desk';
  const old=this.scene.getObjectByName('desk');if(old)this.scene.remove(old);
  this.scene.add(desk);parts.push(desk.geometry,desk.material);
 }

 private paintAddress(ctx:CanvasRenderingContext2D,w:number,h:number){
  paper(ctx,w,h,art.kraft,this.linen);
  const {writing,stamp,postmark}=art,turn=Math.PI/180;
  ctx.scale(w/1000,w/1000);ctx.lineCap='round';
  ctx.save();ctx.translate(writing.x,writing.y);ctx.rotate(writing.turn*turn);
  ctx.fillStyle=ctx.strokeStyle=art.ink;ctx.lineWidth=6;
  ctx.fill(new Path2D(writing.words));ctx.stroke(new Path2D(writing.underline));ctx.restore();

  // The moving-day print doubles as the postage stamp.
  ctx.save();ctx.translate(stamp.x+stamp.width/2,stamp.y+stamp.height/2);ctx.rotate(stamp.turn*turn);ctx.translate(-stamp.width/2,-stamp.height/2);
  ctx.fillStyle='rgba(70,40,10,.16)';ctx.fillRect(-2,4,stamp.width+4,stamp.height+2);
  ctx.fillStyle='#fffaf0';ctx.fillRect(0,0,stamp.width,stamp.height);
  ctx.fillStyle=art.kraft;for(const [x,y] of stamp.holes){ctx.beginPath();ctx.arc(x,y,stamp.tooth,0,7);ctx.fill();}
  if(this.stamp.naturalWidth)ctx.drawImage(this.stamp,stamp.border,stamp.border,stamp.width-stamp.border*2,stamp.height-stamp.border*2);
  ctx.restore();
  ctx.strokeStyle='rgba(43,60,99,.62)';ctx.lineWidth=5.5;ctx.stroke(new Path2D(postmark.waves));
  for(const ring of postmark.rings){ctx.beginPath();ctx.arc(postmark.x,postmark.y,ring,0,7);ctx.stroke();}
  ctx.fillStyle='rgba(43,60,99,.7)';ctx.fill(new Path2D(postmark.heart));
 }

 /* Called just before opening or closing, once the fonts and the final layout are known. */
 prepareSheet(article:HTMLElement,top:number,left:number){
  this.sheetParts.forEach(part=>part.dispose());this.sheetParts=[];
  if(this.sheetGroup)this.scene.remove(this.sheetGroup);
  const width=article.offsetWidth,height=article.offsetHeight,letter=this.letter;
  this.measure(width,height);
  Object.assign(letter,{top:this.closed/2-top,x:left+width/2-this.width/2});
  this.sheet=new Sheet(width,height);
  const ratio=Math.min(this.ratio*1.15,Math.min(6144,this.renderer.capabilities.maxTextureSize)/height),sharp=this.renderer.capabilities.getMaxAnisotropy();
  const written=paintSheet(article,ratio,this.linen);
  const front=written;
  const back=surface(width,height,ratio*.6,ctx=>{ctx.fillStyle='#faf1df';ctx.fillRect(0,0,width,height);ctx.globalAlpha=.1;ctx.drawImage(written,0,0,width,height);});
  const group=new Group(),parts=this.sheetParts;
  for(const [canvas,side] of [[front,FrontSide],[back,BackSide]] as const){
   const map=asTexture(canvas,sharp);parts.push(map);
   this.add(group,this.sheet.geometry,new MeshLambertMaterial({map,side}),parts,side===FrontSide);
  }
  // The sheet always casts, whichever side faces the light.
  group.children.forEach(child=>{((child as Mesh).material as MeshLambertMaterial).shadowSide=DoubleSide;});
  this.sheetGroup=group;this.scene.add(group);
 }

 point(x:number,y:number,lift:number){this.tilt.tx=x;this.tilt.ty=y;this.tilt.tl=lift;}
 /* Returns true while the resting envelope still has momentum. */
 drift(dt:number){
  const t=this.tilt,k=Math.min(1,dt*7);
  t.x+=(t.tx-t.x)*k;t.y+=(t.ty-t.y)*k;t.lift+=(t.tl-t.lift)*k;
  return Math.abs(t.tx-t.x)+Math.abs(t.ty-t.y)+Math.abs(t.tl-t.lift)>.002;
 }

 /* Draws the busiest moment once and covers it again before the screen updates, so the first opening has nothing left to load. */
 warm(){this.render(1.9);this.render(0);}

 render(time:number){
  const {slot,letter,envelope,tilt,thickness:deep}=this,w=slot.width,h=w*envelopeRatio;
  const flip=ease(span(time,0,.95)),idle=1-span(time,0,.5);
  const homeX=slot.x-this.width/2,homeY=this.closed/2-slot.y;
  envelope.rotation.set((tilt.y*.2)*idle+Math.sin(flip*Math.PI)*.16,Math.PI*(1-flip)+(tilt.x*.26)*idle,mix(-.07,.0,flip)*1,'ZYX');
  const rise=ease(span(time,1.72,2.62)),carry=ease(span(time,2.5,letter.long?4.3:3.7)),arc=Math.sin(carry*Math.PI);
  const size=mix(letter.scale,1,carry),near=letter.long?size/letter.scale:1;
  const settled=homeY-mix(0,h*.12,ease(span(time,1.5,2.5)));
  if(letter.long){
   const pull=ease(span(time,2.5,this.duration));
   envelope.position.set(mix(homeX,letter.x,carry),mix(settled,letter.top-letter.height-h*1.5,pull),mix(-14,-2,flip)+tilt.lift*26*idle+Math.sin(flip*Math.PI)*190);
  }else{
   const tuck=ease(span(time,2.6,3.6));
   envelope.position.set(mix(homeX,letter.x,tuck),mix(settled,letter.top-Math.max(letter.height*.55,h*1.26),tuck),-14+tilt.lift*26*idle+Math.sin(flip*Math.PI)*190-tuck*(deep+14));
  }
  envelope.scale.setScalar(near);

  // The seal gives a little, then lifts away in one piece with the flap.
  const press=span(time,.95,1.2);
  const open=(1-Math.cos(span(time,1.14,1.98)*Math.PI))/2,settle=Math.sin(span(time,1.84,2.3)*Math.PI)*.07;
  const stuck=span(time,1.02,1.2)*.12*(1-span(time,1.18,1.3));
  const angle=stuck+(Math.PI+.06)*open-settle;
  const curl=.5*Math.sin(Math.PI*span(time,1.15,1.95))+.05;
  if(this.flap&&this.seal){
   const reach=h*.66,base=mix(deep+7,-.5,ease(span(time,1.3,1.8)));
   const profile=this.flap.shape(s=>angle-curl*(s/reach)**1.4*mix(1,.4,span(open,.9,1)));
   for(const child of envelope.children)if((child as Mesh).geometry===this.flap.geometry)child.position.set(0,h/2,base);
   const tip=profile[this.flap.stations.findIndex(s=>s>=reach*.84)];
   this.seal.position.set(0,h/2+tip.y+Math.sin(tip.a)*1,base+tip.z+Math.cos(tip.a)*1);
   this.seal.rotation.set(-tip.a,0,.12);
   this.seal.scale.setScalar(1);this.seal.scale.z=1-Math.sin(press*Math.PI)*.35;
  }

  if(this.sheet&&this.sheetGroup){
   const {height,scale}=letter,group=this.sheetGroup,y=envelope.position.y,length=height*scale;
   const inside=letter.long?y+h*.43*near:y-h*.45+length;
   group.visible=time>.9;
   group.scale.setScalar(size);
   group.position.set(
    mix(homeX,letter.x,carry)+arc*(letter.long?0:16),
    mix(mix(inside,letter.long?inside+h*.86:settled-h*.45+length+h*.97,rise),letter.top,carry)+arc*(letter.long?0:34),
    letter.long?envelope.position.z+mix(1.5,2,carry):mix(mix(envelope.position.z+1.5,20,ease(span(time,2.45,2.7))),0,carry)+arc*230);
   group.rotation.set(-arc*(letter.long?0:.22),arc*(letter.long?0:-.1),letter.long?0:Math.sin(rise*Math.PI)*-.02+arc*.035);
   const floor=letter.long?(y-h*.46*near-group.position.y)/size:-height;
   // Real paper is never quite flat: it leans out of the pocket, bellies in the air and its corners land last.
   const free=letter.long?Math.max(1,(group.position.y-(y+h*.5*near))/size):height,rest=span(time,letter.long?3.6:3.3,this.duration),loose=(1-rest)**2*Math.cos(rest*8.5);
   const airy=span(time,1.9,2.6)*(1-rest);
   // Only paper that is clear of the pocket may lean forward, so it always passes in front of the open flap.
   const clear=(at:number)=>letter.long?0:ease(clamp((group.position.y-at*size-(y+h*.5))/(length*.7)));
   this.sheet.shape((across,at)=>{
    const t=at/height,top=Math.max(0,1-at/free);
    if(letter.long)return airy*(top*top*34+Math.sin(Math.min(1,top)*Math.PI)*(across+1)*6)+loose*span(time,3.2,3.6)*Math.max(0,top-.6)*across*across*60;
    return airy*clear(at)*30*(1-carry)+arc*(Math.sin(t*Math.PI*1.1)*58+across*(t-.5)*44)+(carry>.6?loose*(across*across*t*t*46+(1-t)*(1-t)*across*across*18):0);
   },floor);
  }
  this.renderer.render(this.scene,this.camera);
 }

 dispose(){
  this.parts.forEach(part=>part.dispose());this.sheetParts.forEach(part=>part.dispose());
  this.renderer.dispose();
 }
}
