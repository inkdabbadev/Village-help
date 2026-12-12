import type {Location,Mission} from './domain';
export type StaffBooking={id:string;number:number;name:string;crewId:string;crew:string;designation:string;phone?:string;photo:boolean;mission:string;missionId:string;location:string;locationId:string;color:string;start:string|null;end:string|null;status:string;in:string|null;out:string|null;captain:string|null;whatsapp:string|null;active:boolean;messages:Record<string,string>;notes?:string;skills?:string;extra?:string};
export type StaffLocation=Location&{captain?:string;captain_phone?:string;active:boolean;address?:string;maps?:string;group_url?:string;instructions?:string};
export type HQData={admin:boolean;locations:StaffLocation[];missions:(Mission&{completed:boolean})[];bookings:StaffBooking[];jobs:{kind:string;state:string;attempts:number;error?:string}[]};
export const timeInput=(v:string|null)=>v?new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(v)).replace(' ','T'):'';
export const toIST=(v:FormDataEntryValue|null)=>v?String(v)+':00+05:30':null;
