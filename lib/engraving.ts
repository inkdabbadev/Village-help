/* Banknote engraving. The curve is worked out from the crew number, so no two passes share one. */
export function engravingPaths(seed:number,width:number,top:number,height:number,count=22){
 const a=1.5+seed*7%5*.5,b=3+seed*11%7,phase=seed*2.399%6.28,middle=top+height/2;
 return Array.from({length:count},(_,k)=>{
  const shift=k/(count-1)*Math.PI;let d='';
  for(let x=-12;x<=width+12;x+=12){
   const t=x/width*Math.PI*2,y=middle+height*.46*Math.sin(t*a/2+shift+phase)*Math.cos(t/2+shift*.5)+height*.07*Math.sin(t*b+shift*2);
   d+=(d?'L':'M')+x+' '+y.toFixed(1);
  }
  return d;
 });
}
export const crewSeed=(number:string)=>Number(number.replace(/\D/g,''))||1;
