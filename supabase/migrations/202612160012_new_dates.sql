-- The move is now 18 to 21 December 2026. Every half hour of those four days is open, at every location, in India Standard Time.
delete from public.vh_scheduling_blocks
where start_at>=timestamp '2026-12-12 00:00' at time zone 'Asia/Kolkata'
 and start_at<timestamp '2026-12-15 00:00' at time zone 'Asia/Kolkata';

insert into public.vh_scheduling_blocks(location_id,start_at,open)
select l.id,slots.start_local at time zone 'Asia/Kolkata',true
from public.vh_locations l
cross join generate_series(timestamp '2026-12-18 00:00',timestamp '2026-12-21 23:30',interval '30 minutes') as slots(start_local)
on conflict(location_id,start_at) do update set open=true where not vh_scheduling_blocks.open;

select public.village_queue('sheets','register');
