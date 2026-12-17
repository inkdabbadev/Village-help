export function DestinationArt({variant}:{variant:number}){
 return <svg className="destination-art" viewBox="0 0 360 230" fill="none" aria-hidden="true">
  <circle className="art-sun" cx="285" cy="51" r="26" fill="#f2b04c"/>
  <path d="M22 204H338" stroke="#241a16" strokeWidth="3" strokeLinecap="round"/>
  <path d="M35 194q-12-24 1-37q17 15 8 38m272 0q-15-37 1-52q21 21 7 53" fill="#35487a"/>
  {variant%3===1?<>
   <path d="M80 204V68H278V204" fill="#c9543c" stroke="#241a16" strokeWidth="3"/>
   <path d="M70 68H288L272 46H85Z" fill="#2f4270" stroke="#241a16" strokeWidth="3"/>
   <path d="M99 91H161V154H99Z" fill="#fff3dc" stroke="#241a16" strokeWidth="3"/>
   <path d="M130 91V154M99 122H161" stroke="#241a16" strokeWidth="3"/>
   <path d="M188 91H255V204H188Z" fill="#241a16"/><g className="art-door"><path d="M188 91H255V204H188Z" fill="#2f4270" stroke="#241a16" strokeWidth="3"/><rect x="199" y="102" width="44" height="62" fill="#f9dfb7"/></g>
   <circle cx="244" cy="180" r="3" fill="#f2b04c"/>
   <path d="M97 173H160V182H97Z" fill="#fff3dc"/>
   <path d="M114 173V164M143 173V164" stroke="#241a16" strokeWidth="3"/>
  </>:<>
   <path d="M85 204V100L180 42L274 100V204" fill={variant%3===0?'#e5a45f':'#fff3dc'} stroke="#241a16" strokeWidth="3"/>
   <path d="M68 107L180 32L291 107L281 118L180 51L78 118Z" fill={variant%3===0?'#b5392a':'#2f4270'} stroke="#241a16" strokeWidth="3"/>
   <path d="M155 204V134Q180 111 204 134V204" fill="#241a16"/><path className="art-door" d="M155 204V134Q180 111 204 134V204" fill="#b5392a" stroke="#241a16" strokeWidth="3"/>
   <rect x="103" y="122" width="31" height="42" rx="2" fill="#fff3dc" stroke="#241a16" strokeWidth="3"/>
   <path d="M118 123V164M104 143H133" stroke="#241a16" strokeWidth="3"/>
   <rect x="226" y="122" width="31" height="42" rx="2" fill="#fff3dc" stroke="#241a16" strokeWidth="3"/>
   <path d="M241 123V164M227 143H256" stroke="#241a16" strokeWidth="3"/>
   <circle cx="194" cy="167" r="3" fill="#f2b04c"/>
   <path d="M150 204H211" stroke="#241a16" strokeWidth="4"/>
  </>}
  <g className="art-box"><path d="M46 176L71 169L96 177V204H46Z" fill="#e5a45f" stroke="#241a16" strokeWidth="3"/><path d="M46 176L71 184L96 177M71 184V204" stroke="#241a16" strokeWidth="3"/><path d="M58 173L83 181" stroke="#b5392a" strokeWidth="5"/></g>
  <path d="M290 199V163M290 181Q267 180 274 165Q291 164 290 181M290 174Q309 173 305 155Q286 156 290 174" stroke="#241a16" strokeWidth="3" fill="#35487a"/>
  <path d="M278 187H302L298 204H282Z" fill="#c9543c" stroke="#241a16" strokeWidth="3"/>
  <path d="M34 57l4-8l4 8m-4-8v17M310 108l3-7l3 7" stroke="#241a16" strokeWidth="3" strokeLinecap="round"/>
 </svg>;
}
