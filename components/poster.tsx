// The painted signboard at the top of the homepage, drawn the way trucks are lettered.
const lines=[
 {words:'It takes',x:318,y:364,width:438},
 {words:'a village',x:273,y:462,width:536},
 {words:'to move',x:334,y:556,width:440},
 {words:'a Bhuvi.',x:284,y:648,width:524},
];
const board='M320 345C280 322 225 333 208 375 192 420 225 480 268 535 276 548 270 556 250 562 215 572 196 610 207 690H879C890 610 871 572 836 562 816 556 810 548 818 535 861 480 894 420 878 375 861 333 806 322 766 345Z';
const fronds=[
 'M255 542C190 505 160 470 150 420 148 408 160 412 166 402 172 366 118 352 98 388 78 436 130 505 255 542Z',
 'M255 542C215 510 202 480 201 455 206 438 186 410 160 422 136 444 168 508 255 542Z',
 'M255 542C190 498 120 468 82 492 50 516 64 562 98 563 118 560 123 546 118 534 150 513 200 528 255 542Z',
 'M255 542C190 528 124 540 122 580 122 617 166 626 173 600 176 585 164 578 167 569 185 549 215 546 255 542Z',
 'M255 542C215 545 185 554 186 568 190 583 209 581 206 567 215 556 235 549 255 542Z',
];

function Lettering({className,dx=0,dy=0}:{className:string;dx?:number;dy?:number}){
 return <g className={className} transform={dx||dy?`translate(${dx} ${dy})`:undefined}>{lines.map((line,index)=>
  <text key={line.words} x={line.x} y={line.y} textLength={line.width} lengthAdjust="spacingAndGlyphs" transform={`rotate(-2 543 ${line.y})`} style={{'--i':index} as React.CSSProperties}>{line.words}</text>)}</g>;
}

export function PosterTitle(){
 return <h1 id="invitation-title" className="poster-title">
  <span className="sr-only">It takes a village to move a Bhuvi.</span>
  <svg viewBox="55 225 976 464" aria-hidden="true">
   {[undefined,'translate(1086 0) scale(-1 1)'].map(side=><g key={side||'left'} transform={side}><g className="sign-fronds">{fronds.map(d=><path key={d} d={d}/>)}<path className="frond-shine" d="M112 398Q104 440 160 485M86 512Q104 490 150 506M140 576Q146 556 178 548"/></g></g>)}
   <path className="sign-edge" d={board}/><Lettering className="sign-edge"/>
   <path className="sign-board" d={board}/><Lettering className="sign-board"/>
   {[12,9,6,3].map(step=><Lettering key={step} className="sign-depth" dx={step*.7} dy={step}/>)}
   <Lettering className="sign-face"/>
  </svg>
 </h1>;
}

export function Flower(){
 return <svg className="sign-flower" viewBox="0 0 40 40" aria-hidden="true">
  {[0,90,180,270].map(turn=><ellipse key={turn} cx="20" cy="9.5" rx="5.8" ry="7.5" transform={`rotate(${turn} 20 20)`}/>)}<circle cx="20" cy="20" r="4.4"/>
 </svg>;
}

const cloud='M350 207C330 207 331 196 322 188 310 176 310 140 326 128 340 118 358 124 362 104 366 70 400 52 440 62 452 62 462 56 468 46 490 10 596 10 618 46 624 56 634 62 646 62 686 52 720 70 724 104 728 124 746 118 760 128 776 140 776 176 764 188 755 196 756 207 736 207Z';
/** The yellow board behind the wordmark. Only the homepage shows it. */
export function SignCloud(){
 return <svg className="sign-cloud" viewBox="298 2 490 222" aria-hidden="true">
  {['#241a16','#2f7fae','#241a16','#fbeccb'].map((ink,index)=><path key={index} d={cloud} fill="none" stroke={ink} strokeWidth={[25,20,8,4][index]} strokeLinejoin="round"/>)}
  <path d={cloud} fill="#f8c22c"/>
  {[undefined,'translate(1086 0) scale(-1 1)'].map(side=><path key={side||'left'} transform={side} fill="#2f8a43" d="M486 94C466 88 452 104 438 109 424 113 412 106 414 96 417 88 427 91 425 98 436 94 428 80 414 83 396 88 398 108 414 115 440 124 458 99 486 94ZM456 108C448 118 436 121 426 119 438 128 454 122 456 108Z"/>)}
 </svg>;
}
