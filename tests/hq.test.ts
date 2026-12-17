import assert from 'node:assert/strict';
import {test} from 'node:test';
import {doubleEntries,type CrewMember} from '../lib/hq';

const person=(id:string,name:string,phone:string)=>({id,name,phone,crew:'VLG-'+id,active:true,bookings:[]}) as unknown as CrewMember;

test('Double entries are found once each, with the likeliest first',()=>{
 const groups=doubleEntries([
  person('1','Meera Nair','+919845077889'),person('2','Arun Das','+919000000001'),person('3','Latha Das','+919000000001'),
  person('4','Rohan Iyer','+919845011223'),person('5','rohan  iyer','+919845011223'),person('6','Meera Nair','+919900122334'),person('7','Kabir Shah','+919008012121')
 ]);
 assert.deepEqual(groups.map(g=>[g.likely,g.members.map(m=>m.id)]),[[true,['4','5']],[false,['2','3']],[false,['1','6']]]);
 assert.deepEqual(doubleEntries([person('1','Meera Nair','+919845077889')]),[]);
});
