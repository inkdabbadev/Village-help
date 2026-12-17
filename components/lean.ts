import type {PointerEvent} from 'react';

/* Spread onto a container. Any [data-lean] child tips toward the cursor like a card on a table. */
export const leanCards={
 onPointerMove(event:PointerEvent<HTMLElement>){
  if(event.pointerType!=='mouse'||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const card=(event.target as Element).closest<HTMLElement>('[data-lean]');
  for(const other of event.currentTarget.querySelectorAll<HTMLElement>('[data-leaning]'))if(other!==card)rest(other);
  if(!card)return;
  const box=card.getBoundingClientRect(),x=(event.clientX-box.left)/box.width-.5,y=(event.clientY-box.top)/box.height-.5;
  card.dataset.leaning='';
  card.style.setProperty('--lean-x',(-y*9).toFixed(2)+'deg');card.style.setProperty('--lean-y',(x*11).toFixed(2)+'deg');
  card.style.setProperty('--shine-x',((x+.5)*100).toFixed(1)+'%');card.style.setProperty('--shine-y',((y+.5)*100).toFixed(1)+'%');
 },
 onPointerLeave(event:PointerEvent<HTMLElement>){
  for(const card of event.currentTarget.querySelectorAll<HTMLElement>('[data-leaning]'))rest(card);
 }
};
function rest(card:HTMLElement){
 delete card.dataset.leaning;
 card.style.removeProperty('--lean-x');card.style.removeProperty('--lean-y');
}
