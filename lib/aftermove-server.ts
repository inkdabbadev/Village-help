import {rpc} from './db';
import {equals,hash,seal,uuidRE} from './security';
import type {AftermovePassport} from './aftermove';

export const getAftermove=(token:string)=>rpc<AftermovePassport|null>('village_aftermove_passport',{p_hash:hash(token)});
export const aftermoveAdmissionCode=(ticketId:string)=>'AFM.'+ticketId+'.'+seal('aftermove-admission',ticketId);
export function readAftermoveAdmission(value:string){
 const [kind,id,sig,extra]=value.trim().split('.');
 return kind==='AFM'&&extra===undefined&&uuidRE.test(id)&&sig&&equals(sig,seal('aftermove-admission',id))?id:null;
}
