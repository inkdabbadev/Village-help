'use client';
import {useEffect,useRef} from 'react';
import {Check,Copy,Download,MessageCircle,Trash2} from 'lucide-react';
import {slotLabel} from '@/lib/domain';
import type {CrewMember,DoubleEntry,StaffBooking} from '@/lib/hq';
import {Boxu} from './brand';

export function CrewPhoto({b}:{b:StaffBooking}){
 return b.photo?
 // eslint-disable-next-line @next/next/no-img-element
 <img className="crew-photo" src={'/api/hq?photo='+b.id} alt={'Portrait of '+b.name}/>
 :<Boxu className="crew-photo"/>;
}
const plural=(n:number,word:string)=>n+' '+word+(n===1?'':'s');

/* Possible double entries, side by side, so it is easy to see which one to keep. */
export function DoubleEntries({groups,pick,remove}:{groups:DoubleEntry[];pick:(id:string)=>void;remove:(member:CrewMember)=>void}){
 if(!groups.length)return <p className="double-clear"><Check size={20}/> No double entries. Everyone is here once.</p>;
 return <section className="doubles" aria-labelledby="doubles-title">
  <h2 id="doubles-title"><Copy size={26}/> {groups.length===1?'1 possible double entry':groups.length+' possible double entries'}</h2>
  {groups.map(group=><div className="double" data-likely={group.likely} key={group.key}>
   <p className="double-reason">{group.reason}</p>
   <ul>{group.members.map((m,i)=><li key={m.id}>
    <CrewPhoto b={m.bookings[0]}/>
    <div><strong>{m.name}</strong><span>{m.crew}{i===0?' · joined first':''}{m.active?'':' · inactive'}</span>{m.phone&&<span>{m.phone}</span>}</div>
    <ul className="double-bookings">{m.bookings.map(b=><li key={b.id}>{b.mission}<span>{slotLabel(b.start,b.end)} · {b.status.replaceAll('_',' ')}</span></li>)}</ul>
    <div className="double-actions"><button className="button outline" onClick={()=>pick(m.bookings[0].id)}>View</button><button className="button danger" onClick={()=>remove(m)} aria-label={'Delete '+m.name+', '+m.crew}><Trash2 size={18}/> Delete</button></div>
   </li>)}</ul>
  </div>)}
 </section>;
}

export function CrewDirectory({people,pick,remove}:{people:CrewMember[];pick:(id:string)=>void;remove:(member:CrewMember)=>void}){
 if(!people.length)return <p className="fine">No crew members match this search.</p>;
 return <ul className="directory">{people.map(m=><li key={m.id}>
  <CrewPhoto b={m.bookings[0]}/>
  <div className="directory-who"><h3>{m.name}</h3><p>{m.designation}</p></div>
  <p className="directory-number">{m.crew}<span>{m.active?plural(m.bookings.length,'booking'):'Inactive'}</span></p>
  <div className="directory-actions">
   <button className="plain-link" onClick={()=>pick(m.bookings[0].id)}>View profile and bookings</button>
   <a className="plain-link" href={'/api/card?variant=pass&crew='+m.id}><Download size={17}/> Crew pass</a>
   {m.phone&&<a className="plain-link" href={'https://wa.me/'+m.phone.replace(/\D/g,'')} target="_blank" rel="noreferrer"><MessageCircle size={17}/> WhatsApp</a>}
   <button className="button danger" onClick={()=>remove(m)} aria-label={'Delete '+m.name+', '+m.crew}><Trash2 size={18}/> Delete</button>
  </div>
 </li>)}</ul>;
}

export function DeleteCrew({member,busy,error,close,confirm}:{member:CrewMember;busy:boolean;error:string;close:()=>void;confirm:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const box=dialog.current!;box.showModal();return()=>box.close();},[]);
 const onSite=member.bookings.some(b=>b.status==='checked_in');
 return <dialog className="delete-crew" ref={dialog} aria-labelledby="delete-title" onCancel={event=>{event.preventDefault();if(!busy)close();}}
  onClick={event=>{if(event.target===dialog.current&&!busy)close();}}>
  <div className="delete-body">
   <div className="delete-who"><CrewPhoto b={member.bookings[0]}/><div><h2 id="delete-title">Delete {member.name}?</h2><p>{member.crew}{member.phone?' · '+member.phone:''}</p></div></div>
   {onSite&&<p className="error">They’re checked in on site right now.</p>}
   <p>This permanently removes:</p>
   <ul><li>Their profile, number and notes</li><li>{plural(member.bookings.length,'booking')}, including attendance</li><li>Their photo and crew cards in storage</li><li>Their stars, golden ticket and guestbook note</li></ul>
   <p><strong>You can’t undo this.</strong> Their private link stops working straight away.</p>
   {error&&<p className="error" role="alert">{error}</p>}
   <div className="delete-actions"><button className="button outline" autoFocus disabled={busy} onClick={close}>Keep them</button><button className="button danger solid" disabled={busy} onClick={confirm}><Trash2 size={19}/> {busy?'Deleting…':'Delete permanently'}</button></div>
  </div>
 </dialog>;
}
