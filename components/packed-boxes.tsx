/* One box per real task: an open outline while it waits, taped shut once it is done. */
export function PackedBoxes({total,done}:{total:number;done:number}){
 if(total>24)return null;
 return <ol className="packed-boxes" aria-hidden="true">{Array.from({length:total},(_,index)=><li key={index} className={index<done?'packed':''} style={{'--i':index} as React.CSSProperties}>
  <svg viewBox="0 0 120 120">{index<done?<>
   <path d="M8 38 60 22l52 16v62L60 114 8 100Z" fill="#e5a45f"/><path d="M60 52v62l52-14V38Z" fill="#cf8a47"/><path d="M8 38 60 22l52 16-52 14Z" fill="#f3bd7c"/><path d="m30 31 52 15v17l-9 2V48L21 34Z" fill="#b5392a"/><path d="M8 38 60 22l52 16v62L60 114 8 100ZM8 38l52 14 52-14M60 52v62" fill="none" stroke="#241a16" strokeWidth="4" strokeLinejoin="round"/>
  </>:<><path d="M8 44 60 30l52 14v56L60 114 8 100ZM8 44l52 14 52-14M60 58v56M8 44 0 22l50-12 10 20M112 44l8-22-50-12-10 20" fill="none" stroke="#241a16" strokeWidth="3" strokeLinejoin="round" strokeDasharray="7 6"/></>}</svg>
 </li>)}</ol>;
}
