'use client';

import Image from 'next/image';
import {useEffect,useRef,useState} from 'react';

const vertex=`attribute vec2 p;varying vec2 uv;void main(){uv=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}`;

// The artwork is never redrawn. The shader only moves its pixels, using
// moving-day-map.png to tell the figures apart (red, green, blue = left to right).
const fragment=`precision highp float;
varying vec2 uv;
uniform sampler2D art,map,halves;
uniform float side;
uniform vec2 pointer,lens;
uniform float time,walk,press,lensPower,drift;
const vec3 paper=vec3(.976,.875,.718);
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
// The right half is a cut-out, so anything missing from it is bare paper.
vec3 ink(vec2 p){vec4 c=texture2D(art,p);return 1.-mix(paper,c.rgb,c.a)/paper;}
float box(vec2 p,vec2 a,vec2 b,float s){vec2 q=smoothstep(a-s,a+s,p)*(1.-smoothstep(b-s,b+s,p));return q.x*q.y;}
vec2 warp(vec2 p){
 vec3 m=texture2D(map,p).rgb;
 float crew=min(1.,m.r+m.g+m.b);
 float planted=1.-smoothstep(.56,.9,p.y);
 vec3 step3=abs(sin(vec3(walk,walk+1.05,walk+2.2)));
 vec3 lean=sin(vec3(walk,walk+1.05,walk+2.2));
 vec2 d=vec2(0.);
 d.y+=dot(m,step3)*planted*.0085;
 d.x+=dot(m,lean)*planted*(1.-p.y)*.006;
 // Leaves trail behind the box they are riding on.
 float leaves=m.g*(1.-smoothstep(.12,.42,p.y))*smoothstep(.52,.6,p.x);
 d+=leaves*vec2(sin(walk*.9-p.y*13.)*.008,sin(walk*1.8+p.x*22.)*.003);
 // The top box on the third stack is not entirely secure.
 d.x+=m.b*(1.-smoothstep(.2,.42,p.y))*smoothstep(.76,.82,p.x)*sin(walk-.7)*.006;
 float truck=box(p,vec2(.0,.12),vec2(.47,.7),.03)*(1.-crew);
 d.y+=truck*(1.-smoothstep(.56,.66,p.y))*(sin(time*34.)*.0007+sin(time*2.6)*.0016);
 float dog=box(p,vec2(-.02,.71),vec2(.236,.93),.02)*(1.-m.r);
 d.y+=dog*(1.-smoothstep(.83,.9,p.y))*abs(sin(walk*1.5))*.009;
 float tail=box(p,vec2(.0,.7),vec2(.09,.79),.018);
 d.x+=tail*sin(walk*4.)*(.8-p.y)*.1;
 float depth=dot(m,vec3(.75,.95,1.15))+truck*.2+dog*.9;
 d+=pointer*(depth-.35)*vec2(.011,.006);
 // Hand-drawn line boil, held on twos like a pencil test.
 float frame=floor(time*7.);
 d+=(vec2(noise(p*11.+frame*3.1),noise(p*11.+40.+frame*2.3))-.5)*.0016;
 return p-d;
}
float plate(vec2 p,float delay,float angle){
 float t=clamp((press-delay)/1.25,0.,1.);
 float local=clamp(t*1.7-p.x*.7,0.,1.);
 vec2 g=vec2(p.x*1.3333,p.y)*95.;
 float c=cos(angle),s=sin(angle);
 vec2 cell=fract(mat2(c,-s,s,c)*g)-.5;
 float r=local*.8;
 return smoothstep(r+.05,r-.05,length(cell))*step(.001,local);
}
void main(){
 vec2 p=warp(uv);
 float near=lensPower*(1.-smoothstep(.0,.2,length((uv-lens)*vec2(1.3333,1.))));
 float a=1.-smoothstep(.2,1.9,press);
 vec2 off=vec2(.011,-.006)*(a+near*.75)+vec2(.006,.002)*drift;
 vec3 inkR=ink(p+off);
 vec3 inkG=ink(p-off*.8);
 vec3 inkB=ink(p+off.yx*.6);
 vec3 color=paper*vec3(1.-inkR.r*plate(uv,.85,.26),1.-inkG.g*plate(uv,.42,1.3),1.-inkB.b*plate(uv,0.,0.));
 vec2 edge=smoothstep(vec2(0.),vec2(.012,.02),uv)*smoothstep(vec2(0.),vec2(.012,.03),1.-uv);
 // Feather bare paper into the page, but never fade anything that carries ink.
 vec2 wide=smoothstep(vec2(0.),vec2(.14,.2),uv)*smoothstep(vec2(0.),vec2(.14,.12),1.-uv);
 vec3 bare=abs(paper-color);
 float ink=smoothstep(.07,.2,max(bare.r,max(bare.g,bare.b)));
 float alpha=edge.x*edge.y*mix(wide.x*wide.y,1.,ink);
 // On wide screens the main print keeps only the truck side.
 alpha*=texture2D(art,p).a*mix(1.,texture2D(halves,p).r,side);
 gl_FragColor=vec4(color*alpha,alpha);
}`;

// Wide screens stand the two halves of the print either side of the sign. The twin carries the right half.
export function LivingPrint({paused,twin=false}:{paused:boolean;twin?:boolean}){
 const frame=useRef<HTMLDivElement>(null);
 const canvas=useRef<HTMLCanvasElement>(null);
 const image=useRef<HTMLImageElement>(null);
 const held=useRef(paused);
 const [live,setLive]=useState(false);
 useEffect(()=>{held.current=paused;},[paused]);

 useEffect(()=>{
  const host=frame.current!,surface=canvas.current!,source=image.current!;
  if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const gl=surface.getContext('webgl',{alpha:true,premultipliedAlpha:true,antialias:false});
  if(!gl)return;
  // Matches the wide layout in poster.css.
  const parted=window.matchMedia('(min-width:1000px) and (min-aspect-ratio:11/10)');
  let request=0,visible=true,stopped=false;
  const cleanup:(()=>void)[]=[];

  // Listen from the start: the context can go while the pictures are still loading.
  const lost=()=>{stopped=true;setLive(false);};
  surface.addEventListener('webglcontextlost',lost);
  cleanup.push(()=>surface.removeEventListener('webglcontextlost',lost));

  const compile=(type:number,code:string)=>{const shader=gl.createShader(type)!;gl.shaderSource(shader,code);gl.compileShader(shader);return shader;};
  const program=gl.createProgram()!;
  gl.attachShader(program,compile(gl.VERTEX_SHADER,vertex));
  gl.attachShader(program,compile(gl.FRAGMENT_SHADER,fragment));
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))return;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
  const p=gl.getAttribLocation(program,'p');
  gl.enableVertexAttribArray(p);gl.vertexAttribPointer(p,2,gl.FLOAT,false,0,0);
  const uniform=(name:string)=>gl.getUniformLocation(program,name);
  const at={pointer:uniform('pointer'),lens:uniform('lens'),time:uniform('time'),walk:uniform('walk'),press:uniform('press'),lensPower:uniform('lensPower'),drift:uniform('drift'),side:uniform('side')};

  const texture=(unit:number,picture:HTMLImageElement)=>{
   gl.activeTexture(gl.TEXTURE0+unit);
   gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
   gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,picture);
   for(const [key,value] of [[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE],[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR]])gl.texParameteri(gl.TEXTURE_2D,key,value);
  };

  const pointer={x:0,y:0,tx:0,ty:0,lx:.5,ly:.5,power:0,target:0};
  const move=(event:PointerEvent)=>{
   const box=host.getBoundingClientRect();
   pointer.tx=(event.clientX/window.innerWidth-.5)*2;
   pointer.ty=(event.clientY/window.innerHeight-.5)*2;
   pointer.lx=(event.clientX-box.left)/box.width;pointer.ly=(event.clientY-box.top)/box.height;
   pointer.target=event.pointerType==='mouse'&&pointer.lx>0&&pointer.lx<1&&pointer.ly>0&&pointer.ly<1?1:0;
  };
  let scroll=window.scrollY,hurry=0;
  const onScroll=()=>{hurry=Math.min(1,hurry+Math.abs(window.scrollY-scroll)/260);scroll=window.scrollY;};
  let last=0,time=0,walk=0,press=0;
  const draw=(now:number)=>{
   request=0;
   const dt=Math.min(.05,(now-(last||now))/1000);last=now;
   if(press<2.6)press+=dt;
   if(!held.current){
    time+=dt;walk+=dt*(4.1+hurry*7);
    pointer.x+=(pointer.tx-pointer.x)*Math.min(1,dt*4);pointer.y+=(pointer.ty-pointer.y)*Math.min(1,dt*4);
   }
   pointer.power+=((held.current?0:pointer.target)-pointer.power)*Math.min(1,dt*6);
   hurry*=Math.exp(-dt*2.6);
   gl.uniform2f(at.pointer,pointer.x,pointer.y);gl.uniform2f(at.lens,pointer.lx,pointer.ly);
   gl.uniform1f(at.time,time);gl.uniform1f(at.walk,walk);gl.uniform1f(at.press,press);
   gl.uniform1f(at.lensPower,pointer.power);gl.uniform1f(at.drift,held.current?0:hurry);
   gl.uniform1f(at.side,!twin&&parted.matches?1:0);
   gl.drawArrays(gl.TRIANGLES,0,3);
   if(visible&&!stopped)request=requestAnimationFrame(draw);
  };
  const resize=()=>{
   const ratio=Math.min(window.devicePixelRatio||1,2);
   surface.width=Math.round(host.clientWidth*ratio);surface.height=Math.round(host.clientHeight*ratio);
   gl.viewport(0,0,surface.width,surface.height);
  };

  const start=async()=>{
   const map=new window.Image();map.src='/moving-day-map.png';
   const halves=new window.Image();halves.src='/moving-day-halves.png';
   await Promise.all([source.decode(),map.decode(),halves.decode()]);
   if(stopped)return;
   texture(0,source);texture(1,map);texture(2,halves);
   gl.uniform1i(uniform('art'),0);gl.uniform1i(uniform('map'),1);gl.uniform1i(uniform('halves'),2);
   resize();
   const size=new ResizeObserver(resize);size.observe(host);
   const seen=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;last=0;if(visible&&!request)request=requestAnimationFrame(draw);});
   seen.observe(host);
   window.addEventListener('pointermove',move,{passive:true});
   window.addEventListener('scroll',onScroll,{passive:true});
   cleanup.push(()=>{size.disconnect();seen.disconnect();window.removeEventListener('pointermove',move);window.removeEventListener('scroll',onScroll);});
   if(!gl.isContextLost())setLive(true);
  };
  void start().catch(()=>{/* The original image stays on the page. */});
  return()=>{stopped=true;cancelAnimationFrame(request);cleanup.forEach(run=>run());};
 },[twin]);

 return <div className={twin?'living-print-twin':'living-print'} ref={frame} data-live={live}>
  <Image ref={image} priority src={twin?'/moving-day-poster-right.webp':'/moving-day-poster.webp'} width={1280} height={960} sizes="(max-width: 860px) 100vw, 60vw" alt={twin?'':'Friends carrying boxes, a lamp and a plant beside a little moving truck.'}/>
  <canvas ref={canvas} aria-hidden="true"/>
 </div>;
}
