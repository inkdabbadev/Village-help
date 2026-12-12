insert into locations(id,name,locality,color,icon,capacity,remote,instructions) values
 ('a','Old House','Packing HQ','#C43D30','home',8,false,'Check in with your location captain when you arrive.'),
 ('b','Office / Studio','Studio HQ','#2448B8','studio',5,false,'Ask the captain where labelled equipment should go.'),
 ('c','New House','Unpacking HQ','#687448','plant',6,false,'Check in before carrying boxes inside.'),
 ('d','Remote Support','From anywhere','#9E591E','heart',12,true,'Tell us when you can help in your registration notes.');
insert into missions(id,location_id,name,description,designation,icon,capacity,urgent) values
 ('01-boxes','a','Operation Box It Up','Sort, wrap, label and turn rooms into ready-to-go boxes.','Senior Box Engineer','box',5,true),
 ('02-cables','b','The Cable Untanglers','Coil cables, pack gadgets and get the studio ready for its next chapter.','Chief Cable Untangler','zap',4,false),
 ('03-nest','c','Make It Feel Like Home','Unbox the essentials and help the new place feel a little more lived-in.','Home Transformation Specialist','plant',5,false),
 ('04-remote','d','Mission Control','Coordinate from anywhere, chase a checklist or send some good vibes.','Mission Control Operator','heart',8,false),
 ('05-kitchen','a','Kitchen Packing','Wrap kitchenware and label the boxes we will need first.','Minister of Kitchen Affairs','box',3,false),
 ('06-wardrobe','a','Wardrobe Sorting','Fold, sort and pack the clothes for the trip.','Director of Wardrobe Affairs','box',3,false),
 ('07-logistics','b','Moving Logistics','Help coordinate pick-ups and keep the moving queue clear.','Minister of Moving Things','studio',3,false),
 ('08-fuel','c','Crew Refreshments','Keep water and snacks within reach of the crew.','Chief Fuel Officer','heart',3,false);
insert into scheduling_blocks(location_id,start_at)
 select l.id,g from locations l cross join generate_series(date '2026-12-12',date '2026-12-14',interval '1 day') as dates(local_day)
 cross join lateral generate_series((local_day::date+time '09:00') at time zone 'Asia/Kolkata',
 (local_day::date+time '19:30') at time zone 'Asia/Kolkata',interval '30 minutes') g
 where not l.remote;

select village_queue('sheets','register');
