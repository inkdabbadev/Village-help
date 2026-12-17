import type {Location,Mission} from './domain';
export type StaffBooking={id:string;number:number;name:string;crewId:string;crew:string;designation:string;phone?:string;photo:boolean;mission:string;missionId:string;location:string;locationId:string;color:string;start:string|null;end:string|null;status:string;in:string|null;out:string|null;captain:string|null;whatsapp:string|null;active:boolean;messages:Record<string,string>;notes?:string;skills?:string;extra?:string};
export type StaffLocation=Location&{captain?:string;captain_phone?:string;active:boolean;address?:string;maps?:string;group_url?:string;instructions?:string};
export type HQData={admin:boolean;locations:StaffLocation[];missions:(Mission&{completed:boolean})[];bookings:StaffBooking[];jobs:{kind:string;state:string;attempts:number;error?:string}[]};
export const timeInput=(v:string|null)=>v?new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(v)).replace(' ','T'):'';
export const toIST=(v:FormDataEntryValue|null)=>v?String(v)+':00+05:30':null;

export type CrewMember={id:string;crew:string;name:string;phone?:string;designation:string;active:boolean;bookings:StaffBooking[]};
export type DoubleEntry={key:string;reason:string;likely:boolean;members:CrewMember[]};
/* One entry per person, oldest first: crew numbers are handed out in joining order. */
export function crewMembers(bookings:StaffBooking[]):CrewMember[]{
 const people=new Map<string,CrewMember>();
 for(const b of bookings){
  const person=people.get(b.crewId)||{id:b.crewId,crew:b.crew,name:b.name,phone:b.phone,designation:b.designation,active:b.active,bookings:[]};
  person.bookings.push(b);people.set(b.crewId,person);
 }
 return [...people.values()].sort((a,b)=>a.crew.localeCompare(b.crew,'en',{numeric:true}));
}
const nameKey=(name:string)=>name.normalize('NFKD').toLowerCase().replace(/[\p{M}\p{P}\p{Z}\s]+/gu,'');
const alike=(a:string,b:string)=>Boolean(a&&b)&&(a.startsWith(b)||b.startsWith(a));
export function doubleEntries(people:CrewMember[]):DoubleEntry[]{
 const collect=(key:(p:CrewMember)=>string|undefined)=>{
  const groups=new Map<string,CrewMember[]>();
  for(const p of people){const k=key(p);if(k)groups.set(k,[...(groups.get(k)||[]),p]);}
  return [...groups].filter(([,members])=>members.length>1);
 };
 const found:DoubleEntry[]=collect(p=>p.phone).map(([key,members])=>{
  const likely=members.some((a,i)=>members.slice(i+1).some(b=>alike(nameKey(a.name),nameKey(b.name))));
  return {key,members,likely,reason:likely?'Same name and number':'Same number, different names. It could be a shared phone.'};
 });
 for(const [key,members] of collect(p=>nameKey(p.name))){
  if(!found.some(group=>members.every(m=>group.members.includes(m))))found.push({key,members,likely:false,reason:'Same name, different numbers'});
 }
 return found.sort((a,b)=>Number(b.likely)-Number(a.likely));
}
