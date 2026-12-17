import {rpc,download,filePath} from './db';
import {hash,validToken} from './security';
import type {Crew,Selection} from './domain';
import {z} from 'zod';
import {parsePhoneNumberFromString} from 'libphonenumber-js/max';
import {referralPattern} from './aftermove';
import {greenConfiguration} from './green-api';

export type Registration = { name:string;phone:string;designation:string;notes?:string;skills?:string;extra?:string;consent:boolean;sharePhoto:boolean;bookings:Selection[] };
const clean=(max:number)=>z.string().trim().max(max).refine(s=>!/[\p{Cc}\u202A-\u202E\u2066-\u2069]/u.test(s),'Remove unsupported control characters.');
const bookings=z.array(z.object({mission:z.string().regex(/^[a-z\d_-]{1,50}$/i),start:z.iso.datetime({offset:true}).nullable(),end:z.iso.datetime({offset:true}).nullable()})).min(1).max(12);
export const requestSchema=z.object({id:z.uuid(),token:z.string().refine(validToken).optional(),photoPending:z.boolean().optional(),again:z.boolean().optional(),referral:z.string().regex(referralPattern).optional(),
 bookings,profile:z.object({name:clean(90).refine(s=>s.length>0),phone:z.string().trim().max(28),designation:clean(65).refine(s=>s.length>0),
 notes:clean(400).optional(),skills:clean(200).optional(),extra:clean(200).optional(),consent:z.boolean(),sharePhoto:z.boolean()}).optional()});
export function phone(value:string) {
 const parsed=parsePhoneNumberFromString(value,'IN');
 return parsed?.isValid() ? parsed.number : null;
}
export const getCrew=(token:string)=>rpc<Crew|null>('village_crew',{p_hash:hash(token)});
export const getCrewById=(id:string)=>rpc<Crew|null>('village_crew',{p_hash:null,p_id:id});
export async function photoBytes(id:string) {
 const path=await filePath(id);
 return path ? download(path) : null;
}
export const cloudEnabled=()=>process.env.WHATSAPP_DELIVERY_MODE==='cloud' &&
 ['WHATSAPP_ACCESS_TOKEN','WHATSAPP_PHONE_NUMBER_ID','WHATSAPP_GRAPH_API_VERSION','WHATSAPP_BOOKING_TEMPLATE_NAME','WHATSAPP_TEMPLATE_LANGUAGE'].every(key=>Boolean(process.env[key]));
export const notificationTypes=['booking','reminder','instructions','rescheduled','cancelled','thanks'] as const;
export const templateName=(kind:string)=>process.env['WHATSAPP_'+kind.toUpperCase()+'_TEMPLATE_NAME'];
export const whatsappEnabled=()=>cloudEnabled()||Boolean(greenConfiguration());
export const notificationEnabled=(kind:string)=>Boolean(greenConfiguration())||(cloudEnabled()&&Boolean(templateName(kind)));
