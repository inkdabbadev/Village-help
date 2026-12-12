export const zone = 'Asia/Kolkata';
export const halfHour = 1_800_000;

export type Location = { id:string; name:string; locality:string; color:string; icon:string; capacity:number; remote:boolean };
export type Mission = { id:string; location_id:string; name:string; description:string; designation:string; icon:string; capacity:number; urgent:boolean };
export type Slot = { start:string; end:string; remaining:number; state:'available'|'limited'|'full'|'elapsed'|'closed'|'urgent' };
export type Catalogue = { locations:Location[]; missions:Mission[]; days:string[]; slots:Record<string,Slot[]>; demo:boolean };
export type Selection = { mission:string; start:string|null; end:string|null };
export type Booking = { id:string; number:number; mission:string; location:string; locationId:string; color:string; start:string|null; end:string|null; status:string; address?:string; maps?:string; instructions?:string; group?:string; attendance?:string; calendarId?:string; whatsapp?:string };
export type Crew = { id:string; number:string; name:string; designation:string; photo:boolean; sharePhoto:boolean; consent:boolean; bookings:Booking[] };
export const designations = ['Senior Box Engineer','Minister of Moving Things','Head of Good Vibes','Keeper of the Packing Tape','Chief Snack Strategist','Professional Everything Person','Deputy Director of Bubble Wrap'];
export const dayLabel = (value:string, full=false) => new Intl.DateTimeFormat('en-IN',{timeZone:zone,weekday:full?'long':'short',day:'numeric',month:full?'long':'short'}).format(new Date(value.length===10 ? value+'T12:00:00+05:30' : value));
export const timeLabel = (value:string) => new Intl.DateTimeFormat('en-IN',{timeZone:zone,hour:'numeric',minute:'2-digit',hour12:true}).format(new Date(value));
export const dateKey = (value:string) => new Intl.DateTimeFormat('en-CA',{timeZone:zone,dateStyle:'short'}).format(new Date(value));
export const slotLabel = (start:string|null,end:string|null) => start && end ? dayLabel(start)+' · '+timeLabel(start)+'–'+timeLabel(end) : 'Flexible remote support';
export const sameInstant = (a:string|null,b:string|null) => a === b || (a !== null && b !== null && Date.parse(a) === Date.parse(b));
export function contiguousSlots(slots:Slot[],start:string,count:number) {
  const at = slots.findIndex(slot=>sameInstant(slot.start,start));
  if (at < 0) return [];
  const block = slots.slice(at,at+count);
  return block.length===count && block.every((slot,index)=>slot.remaining>0 && !['elapsed','closed','full'].includes(slot.state) && (!index || sameInstant(block[index-1].end,slot.start))) ? block : [];
}
export function primaryBooking(bookings:Booking[], now=Date.now()) {
  const active=bookings.filter(b=>!['cancelled','no_show','completed'].includes(b.status));
  return active.find(b=>b.end && Date.parse(b.end)>now) ?? active.find(b=>!b.start) ?? [...active].reverse()[0] ?? bookings[0];
}
export const calStamp = (date:string) => new Date(date).toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'');
