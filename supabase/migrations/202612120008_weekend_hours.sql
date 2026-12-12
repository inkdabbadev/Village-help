-- Open every half-hour of the campaign weekend in India Standard Time.
insert into public.vh_scheduling_blocks (location_id, start_at, open)
select l.id, slots.start_local at time zone 'Asia/Kolkata', true
from public.vh_locations l
cross join generate_series(
 timestamp '2026-12-12 00:00',
 timestamp '2026-12-13 23:30',
 interval '30 minutes'
) as slots(start_local)
where not l.remote
on conflict (location_id, start_at) do update
set open = true
where not vh_scheduling_blocks.open;

select public.village_queue('sheets', 'register');
