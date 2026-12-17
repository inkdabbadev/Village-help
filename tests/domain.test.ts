import assert from 'node:assert/strict';
import test from 'node:test';
import {calStamp,contiguousSlots,dateKey,dayLabel,dayPart,primaryBooking,timeLabel,type Booking,type Slot} from '../lib/domain';
import {phone} from '../lib/crew';

test('IST labels and calendar export are consistent across midnight UTC',()=>{
 assert.equal(dateKey('2026-12-12T20:00:00Z'),'2026-12-13');
 assert.match(dayLabel('2026-12-13'),/13/);
 assert.match(timeLabel('2026-12-12T20:00:00Z'),/^1:30/);
 assert.equal(calStamp('2026-12-13T01:30:00+05:30'),'20261212T200000Z');
});
test('custom contiguous blocks collapse at closed, full or missing increments',()=>{
 const row=(start:string,end:string,state:Slot['state']='available'):Slot=>({start,end,remaining:1,state});
 const a=row('2026-12-13T10:00:00+05:30','2026-12-13T10:30:00+05:30');
 const b=row('2026-12-13T10:30:00+05:30','2026-12-13T11:00:00+05:30','limited');
 const c=row('2026-12-13T11:30:00+05:30','2026-12-13T12:00:00+05:30');
 assert.equal(contiguousSlots([a,b,c],a.start,2).length,2);
 assert.equal(contiguousSlots([a,b,c],a.start,3).length,0);
 assert.equal(contiguousSlots([a,{...b,state:'closed'}],a.start,2).length,0);
});
test('normalises India and international phones and rejects unassigned shapes',()=>{
 assert.equal(phone('98765 43210'),'+919876543210');
 assert.equal(phone('+1 (415) 555-2671'),'+14155552671');
 assert.equal(phone('+91 123'),null);
});
test('passes promote the next active booking',()=>{
 const base={number:1,mission:'Boxes',location:'House',locationId:'a',color:'#C43D30'};
 const bookings:Booking[]=[
  {...base,id:'cancelled',start:'2026-12-13T10:00:00Z',end:'2026-12-13T10:30:00Z',status:'cancelled'},
  {...base,id:'next',start:'2026-12-14T10:00:00Z',end:'2026-12-14T10:30:00Z',status:'confirmed'}
 ];
 assert.equal(primaryBooking(bookings,Date.parse('2026-12-12T10:00:00Z'))?.id,'next');
});

test('time slots fall into the right part of the IST day',()=>{
 assert.deepEqual(['00:00','04:30','05:00','11:30','12:00','16:30','17:00','23:30'].map(clock=>dayPart('2026-12-18T'+clock+':00+05:30')),
  ['Late night','Late night','Morning','Morning','Afternoon','Afternoon','Evening','Evening']);
});
