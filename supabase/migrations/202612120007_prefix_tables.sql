-- Rename application tables in place so existing data and grants carry over.
alter table public.locations rename to vh_locations;
alter table public.missions rename to vh_missions;
alter table public.scheduling_blocks rename to vh_scheduling_blocks;
alter table public.application_settings rename to vh_application_settings;
alter table public.travel_buffers rename to vh_travel_buffers;
alter table public.volunteers rename to vh_volunteers;
alter table public.volunteer_photos rename to vh_volunteer_photos;
alter table public.notification_consents rename to vh_notification_consents;
alter table public.bookings rename to vh_bookings;
alter table public.booking_missions rename to vh_booking_missions;
alter table public.booking_requests rename to vh_booking_requests;
alter table public.crew_cards rename to vh_crew_cards;
alter table public.location_captains rename to vh_location_captains;
alter table public.village_admins rename to vh_admins;
alter table public.attendance_records rename to vh_attendance_records;
alter table public.whatsapp_messages rename to vh_whatsapp_messages;
alter table public.whatsapp_webhook_events rename to vh_whatsapp_webhook_events;
alter table public.calendar_sync rename to vh_calendar_sync;
alter table public.sheets_sync rename to vh_sheets_sync;
alter table public.integration_outbox rename to vh_integration_outbox;
alter table public.audit_logs rename to vh_audit_logs;
alter table public.village_rate rename to vh_rate;

-- Rebind function bodies to the new names. RPC names and response fields stay stable.
create or replace function village_queue(p_kind text,p_subject text) returns void language sql set search_path=public as $$
 insert into vh_integration_outbox(kind,subject) values(p_kind,p_subject)
 on conflict(kind,subject) do update set revision=vh_integration_outbox.revision+1,
 state=case when vh_integration_outbox.state='running' then 'running' else 'pending' end,
 attempts=case when vh_integration_outbox.state='running' then vh_integration_outbox.attempts else 0 end,run_at=now(),error=null;
$$;

create or replace function village_catalogue() returns jsonb language sql set search_path=public as $$
 select jsonb_build_object(
 'locations',coalesce((select jsonb_agg(to_jsonb(l)-array['address','maps','captain','captain_phone','instructions','group_url','active'] order by id) from vh_locations l where active),'[]'),
 'missions',coalesce((select jsonb_agg(to_jsonb(m)-array['notes','completed'] order by m.id) from vh_missions m join vh_locations l on l.id=m.location_id where not m.completed and l.active),'[]'),
 'days',coalesce((select jsonb_agg(local_date order by local_date) from (select distinct (b.start_at at time zone 'Asia/Kolkata')::date as local_date from vh_scheduling_blocks b join vh_locations l on l.id=b.location_id where l.active) d),'[]'),
 'slots',coalesce((select jsonb_object_agg(m.id,coalesce((select jsonb_agg(jsonb_build_object(
   'start',b.start_at,'end',b.start_at+interval '30 minutes','remaining',greatest(0,q.remaining),'state',
   case when not b.open then 'closed' when b.start_at<=now() then 'elapsed' when q.remaining<=0 then 'full'
   when q.remaining=1 then 'limited' when m.urgent then 'urgent' else 'available' end) order by b.start_at)
   from vh_scheduling_blocks b cross join lateral (
    select least(least(l.capacity,coalesce(b.capacity,l.capacity))-count(*)::int,
    m.capacity-count(*) filter(where r.mission_id=m.id)::int) remaining
    from vh_bookings r where r.location_id=l.id and r.status<>'cancelled' and r.start_at<b.start_at+interval '30 minutes' and r.end_at>b.start_at
   ) q where b.location_id=l.id),'[]')) from vh_missions m join vh_locations l on l.id=m.location_id where l.active and not m.completed),'{}'));
$$;

create or replace function village_validate(p_volunteer uuid,p_mission text,p_start timestamptz,p_end timestamptz,p_ignore uuid default null) returns text
language plpgsql set search_path=public as $$
declare l vh_locations; m vh_missions; block vh_scheduling_blocks; stamp timestamptz; other record; loc_count int; mission_count int; gap int;
begin
 select * into m from vh_missions where id=p_mission;
 select * into l from vh_locations where id=m.location_id;
 if m.id is null or m.completed or not coalesce(l.active,false) then raise exception 'This mission has closed.'; end if;
 if p_start is null and p_end is null and l.remote then
  if exists(select 1 from vh_bookings where volunteer_id=p_volunteer and mission_id=m.id and start_at is null and status<>'cancelled' and id is distinct from p_ignore) then
   raise exception 'You already have flexible availability for this mission.';
  end if;
  return l.id;
 end if;
 if p_start is null or p_end is null or p_start<=clock_timestamp() or p_end<=p_start or p_end-p_start>interval '12 hours'
  or extract(epoch from p_start)::numeric%1800<>0 or extract(epoch from p_end)::numeric%1800<>0 then
  raise exception 'Choose a future block in 30-minute increments.';
 end if;
 for other in select b.*, loc.remote from vh_bookings b join vh_locations loc on loc.id=b.location_id
  join vh_volunteers booked_volunteer on booked_volunteer.id=b.volunteer_id
  where (b.volunteer_id=p_volunteer or booked_volunteer.phone=(select phone from vh_volunteers where id=p_volunteer))
  and b.status<>'cancelled' and b.id is distinct from p_ignore and b.start_at is not null loop
  if p_start<other.end_at and p_end>other.start_at then raise exception 'These bookings overlap.'; end if;
  if not l.remote and not other.remote and l.id<>other.location_id then
   select coalesce((select minutes from vh_travel_buffers where
    origin=case when p_start>=other.end_at then other.location_id else l.id end
    and destination=case when p_start>=other.end_at then l.id else other.location_id end),
    (select value::text::int from vh_application_settings where key='travel_default_minutes'),45) into gap;
   if greatest(p_start-other.end_at,other.start_at-p_end)<make_interval(mins=>gap) then
    raise exception 'Leave % minutes to travel between these locations.',gap;
   end if;
  end if;
 end loop;
 for stamp in select generate_series(p_start,p_end-interval '30 minutes',interval '30 minutes') loop
  select * into block from vh_scheduling_blocks where location_id=l.id and start_at=stamp and open;
  if block.start_at is null then raise exception 'Part of this time block is closed.'; end if;
  select count(*),count(*) filter(where mission_id=m.id) into loc_count,mission_count from vh_bookings
   where location_id=l.id and id is distinct from p_ignore and status<>'cancelled' and start_at<stamp+interval '30 minutes' and end_at>stamp;
  if loc_count>=least(l.capacity,coalesce(block.capacity,l.capacity)) or mission_count>=m.capacity then
   raise exception 'That time just filled up. Please choose another slot.';
  end if;
 end loop;
 return l.id;
end $$;

create or replace function village_crew(p_hash text,p_id uuid default null) returns jsonb language sql set search_path=public as $$
 select jsonb_build_object('id',v.id,'number','VLG-'||lpad(v.number::text,greatest(4,length(v.number::text)),'0'),
 'name',v.name,'designation',v.designation,'photo',exists(select 1 from vh_volunteer_photos where volunteer_id=v.id),
 'sharePhoto',v.share_photo,'consent',coalesce(n.enabled,false),'bookings',coalesce((
 select jsonb_agg(jsonb_build_object('id',b.id,'number',b.number,'mission',m.name,
 'location',l.name,'locationId',l.id,'color',l.color,'start',b.start_at,'end',b.end_at,'status',b.status,
 'address',case when b.status<>'cancelled' then l.address end,'maps',case when b.status<>'cancelled' then l.maps end,
 'instructions',case when b.status<>'cancelled' then l.instructions end,'group',case when b.status<>'cancelled' then l.group_url end,
 'calendarId',case when cs.event_exists then cs.event_id end,'whatsapp',w.status) order by b.start_at nulls last,b.number)
 from vh_bookings b join vh_missions m on m.id=b.mission_id join vh_locations l on l.id=b.location_id
 left join vh_calendar_sync cs on cs.booking_id=b.id left join vh_whatsapp_messages w on w.booking_id=b.id and w.template='booking' where b.volunteer_id=v.id
 ),'[]')) from vh_volunteers v left join vh_notification_consents n on n.volunteer_id=v.id
 where not v.deleted and ((p_hash is not null and v.active and v.token_hash=p_hash) or v.id=p_id);
$$;

create or replace function village_reserve(p_hash text,p_request uuid,p_fingerprint text,p_body jsonb,p_returning boolean,p_whatsapp boolean)
returns jsonb language plpgsql set search_path=public as $$
declare v vh_volunteers; r vh_booking_requests; item jsonb; b vh_bookings; loc text; phone_value text; s timestamptz; e timestamptz; consent boolean;
begin
 perform pg_advisory_xact_lock(982021);
 select * into r from vh_booking_requests where request_id=p_request;
 if found then
  if r.token_hash<>p_hash or r.fingerprint<>p_fingerprint then raise exception 'This registration was already submitted. Refresh and make a new selection.'; end if;
  return village_crew(p_hash);
 end if;
 if jsonb_typeof(p_body->'bookings') is distinct from 'array' or jsonb_array_length(p_body->'bookings') not between 1 and 12 then
  raise exception 'Choose between one and twelve bookings.'; end if;
 if p_returning then
  select * into v from vh_volunteers where active and not deleted and token_hash=p_hash;
  if v.id is null then raise exception 'This management link has expired.'; end if;
  select enabled into consent from vh_notification_consents where volunteer_id=v.id;
 else
  phone_value=p_body->>'phone';
  if phone_value is null or phone_value !~ '^\+[1-9][0-9]{6,14}$' then raise exception 'Enter a valid WhatsApp number.'; end if;
  -- A shared household number can be registered independently. It never grants profile access.
  insert into vh_volunteers(name,phone,designation,token_hash,notes,skills,extra,share_photo)
  values(p_body->>'name',phone_value,p_body->>'designation',p_hash,p_body->>'notes',p_body->>'skills',p_body->>'extra',
   coalesce((p_body->>'sharePhoto')::boolean,false)) returning * into v;
  consent=coalesce((p_body->>'consent')::boolean,false);
  insert into vh_notification_consents values(v.id,consent,now());
 end if;
 for item in select * from jsonb_array_elements(p_body->'bookings') loop
  s=(item->>'start')::timestamptz; e=(item->>'end')::timestamptz;
  loc=village_validate(v.id,item->>'mission',s,e);
  insert into vh_bookings(volunteer_id,mission_id,location_id,start_at,end_at)
   values(v.id,item->>'mission',loc,s,e) returning * into b;
  insert into vh_booking_missions values(b.id,b.mission_id);
  if s is not null then perform village_queue('calendar',b.id::text); end if;
  insert into vh_whatsapp_messages(booking_id,status) values(b.id,case when not p_whatsapp then 'not_configured' when not consent then 'awaiting_consent' else 'queued' end);
  if p_whatsapp and consent then
   perform village_queue('whatsapp',b.id::text);
   if coalesce((p_body->>'photoPending')::boolean,false) then
    update vh_integration_outbox set run_at=now()+interval '90 seconds' where kind='whatsapp' and subject=b.id::text;
   end if;
  end if;
 end loop;
 insert into vh_booking_requests values(p_request,p_hash,p_fingerprint,v.id);
 insert into vh_audit_logs(action,actor,target) values('reserve','volunteer',v.id::text);
 perform village_queue('sheets','register');
 return village_crew(p_hash);
end $$;

create or replace function village_rate_limit(p_bucket text,p_limit int) returns boolean language sql set search_path=public as $$
 insert into vh_rate values(p_bucket,1,now()+interval '10 minutes')
 on conflict(bucket) do update set used=case when vh_rate.expires<now() then 1 else vh_rate.used+1 end,
 expires=case when vh_rate.expires<now() then now()+interval '10 minutes' else vh_rate.expires end
 returning used<=p_limit;
$$;

create or replace function village_role(p_user uuid) returns jsonb language sql set search_path=public as $$
 select jsonb_build_object('admin',exists(select 1 from vh_admins where user_id=p_user),
 'locations',coalesce((select jsonb_agg(location_id) from vh_location_captains where user_id=p_user),'[]'));
$$;

create or replace function village_staff(p_user uuid,p_search text default null,p_booking uuid default null) returns jsonb
language plpgsql set search_path=public as $$
declare is_admin boolean; ids text[];
begin
 select exists(select 1 from vh_admins where user_id=p_user) into is_admin;
 select array_agg(location_id) into ids from vh_location_captains where user_id=p_user;
 if not is_admin and ids is null then raise exception 'Staff access is required.'; end if;
 return jsonb_build_object('admin',is_admin,
 'locations',coalesce((select jsonb_agg(case when is_admin then to_jsonb(l)
  else to_jsonb(l)-array['address','maps','group_url','instructions'] end order by id) from vh_locations l where is_admin or l.id=any(ids)),'[]'),
 'missions',coalesce((select jsonb_agg(to_jsonb(m) order by id) from vh_missions m where is_admin or m.location_id=any(ids)),'[]'),
 'bookings',coalesce((select jsonb_agg(jsonb_build_object(
 'id',b.id,'number',b.number,'name',v.name,'crewId',v.id,'crew','VLG-'||lpad(v.number::text,greatest(4,length(v.number::text)),'0'),
 'designation',v.designation,'phone',case when is_admin then v.phone end,'photo',vp.path is not null,
 'mission',m.name,'missionId',m.id,'location',l.name,'locationId',l.id,'color',l.color,
 'start',b.start_at,'end',b.end_at,'status',b.status,'in',a.check_in,'out',a.check_out,'captain',a.captain,
 'whatsapp',w.status,'active',v.active,'notes',case when is_admin then v.notes end,
 'skills',case when is_admin then v.skills end,'extra',case when is_admin then v.extra end,'messages',case when is_admin then coalesce((
  select jsonb_object_agg(mw.template,mw.status) from vh_whatsapp_messages mw where mw.booking_id=b.id
 ),'{}') else '{}'::jsonb end
 ) order by b.start_at nulls last,b.number)
 from vh_bookings b join vh_volunteers v on v.id=b.volunteer_id join vh_missions m on m.id=b.mission_id join vh_locations l on l.id=b.location_id
 left join vh_volunteer_photos vp on vp.volunteer_id=v.id left join vh_attendance_records a on a.booking_id=b.id
 left join vh_whatsapp_messages w on w.booking_id=b.id and w.template='booking'
 where (is_admin or b.location_id=any(ids)) and not v.deleted and (p_booking is null or b.id=p_booking)
 and (p_search is null or upper(trim(p_search))='VLG-'||lpad(v.number::text,greatest(4,length(v.number::text)),'0'))),'[]'),
 'jobs',case when is_admin then coalesce((select jsonb_agg(to_jsonb(q)-array['lease_id','lease_until','subject'] order by run_at desc)
 from vh_integration_outbox q where state in ('pending','failed','running')),'[]') else '[]'::jsonb end);
end $$;

create or replace function village_privacy(p_actor text,p_id uuid,p_action text,p_value boolean default null) returns void
language plpgsql set search_path=public as $$
declare path_value text; b vh_bookings;
begin
 perform pg_advisory_xact_lock(982021);
 if not exists(select 1 from vh_volunteers where id=p_id and not deleted) then raise exception 'Crew member is unavailable.'; end if;
 if p_action in ('photo','delete') then
  delete from vh_volunteer_photos where volunteer_id=p_id returning path into path_value;
  if path_value is not null then perform village_queue('storage',path_value); end if;
  for path_value in delete from vh_crew_cards where volunteer_id=p_id returning path loop
   perform village_queue('storage',path_value);
  end loop;
  update vh_volunteers set share_photo=false where id=p_id;
 end if;
 if p_action in ('delete','deactivate','consent') then
  update vh_notification_consents set enabled=case when p_action='consent' then coalesce(p_value,false) else false end,updated_at=now() where volunteer_id=p_id;
  if p_action<>'consent' or not coalesce(p_value,false) then
   update vh_whatsapp_messages set status='awaiting_consent',updated_at=now()
    where status='queued' and booking_id in (select id from vh_bookings where volunteer_id=p_id);
  end if;
 end if;
 if p_action in ('delete','deactivate') then
  update vh_volunteers set active=false where id=p_id;
  for b in update vh_bookings set status='cancelled' where volunteer_id=p_id and status in ('confirmed','checked_in','checked_out') returning * loop
   perform village_queue('calendar',b.id::text);
  end loop;
 end if;
 if p_action='delete' then
  update vh_volunteers set deleted=true, name='Deleted',designation='Deleted',phone=null,token_hash=null,notes=null,skills=null,extra=null where id=p_id;
  delete from vh_booking_requests where volunteer_id=p_id;
  delete from vh_whatsapp_webhook_events where provider_id in
   (select w.provider_id from vh_whatsapp_messages w join vh_bookings owned on owned.id=w.booking_id where owned.volunteer_id=p_id);
  delete from vh_whatsapp_messages where booking_id in (select id from vh_bookings where volunteer_id=p_id);
  for b in select * from vh_bookings where volunteer_id=p_id loop perform village_queue('calendar',b.id::text); end loop;
 end if;
 insert into vh_audit_logs(action,actor,target) values(p_action,p_actor,p_id::text);
 perform village_queue('sheets','register');
end $$;

create or replace function village_staff_action(p_user uuid,p_body jsonb) returns void language plpgsql set search_path=public as $$
declare v_admin boolean; b vh_bookings; t text:=p_body->>'action'; new_loc text; s timestamptz; e timestamptz; dest text;
 new_limit int:=(p_body->>'capacity')::int; block_open boolean:=(p_body->>'open')::boolean;
 message_template text:=coalesce(p_body->>'notification','booking'); job_subject text;
begin
 perform pg_advisory_xact_lock(982021);
 select exists(select 1 from vh_admins where user_id=p_user) into v_admin;
 if t in ('photo','deactivate','delete') and v_admin then
  perform village_privacy(p_user::text,(p_body->>'crew')::uuid,t); return;
 end if;
 if t='retry' and v_admin then
  update vh_integration_outbox set state='pending',attempts=0,run_at=now(),error=null
   where state='failed' and kind<>'whatsapp';
  return;
 end if;
 if t='capacity' and v_admin then
  if exists(select 1 from vh_scheduling_blocks sb where sb.location_id=p_body->>'location' and sb.start_at+interval '30 minutes'>now()
   and (select count(*) from vh_bookings confirmed where confirmed.location_id=sb.location_id and confirmed.status<>'cancelled'
    and confirmed.start_at<sb.start_at+interval '30 minutes' and confirmed.end_at>sb.start_at)>new_limit) then
   raise exception 'Existing bookings exceed this limit. Reschedule or cancel them before reducing capacity.';
  end if;
  update vh_locations set capacity=new_limit where id=p_body->>'location';
 elsif t='location' and v_admin then
  update vh_locations set name=p_body->>'name',locality=coalesce(p_body->>'locality',''),address=nullif(p_body->>'address',''),
   maps=nullif(p_body->>'maps',''),captain=nullif(p_body->>'captain',''),captain_phone=nullif(p_body->>'captainPhone',''),
   instructions=nullif(p_body->>'instructions',''),group_url=nullif(p_body->>'group',''),
   color=p_body->>'color',icon=p_body->>'icon',active=(p_body->>'active')::boolean where id=p_body->>'location';
 elsif t='mission' and v_admin then
  if new_limit is not null and exists(select 1 from vh_bookings planned where planned.mission_id=p_body->>'mission'
   and planned.end_at>now() and planned.status<>'cancelled' and
   (select count(*) from vh_bookings confirmed where confirmed.mission_id=planned.mission_id and confirmed.status<>'cancelled'
    and confirmed.start_at<=planned.start_at and confirmed.end_at>planned.start_at)>new_limit) then
   raise exception 'Existing bookings exceed this mission limit.';
  end if;
  update vh_missions set capacity=coalesce(new_limit,capacity),completed=coalesce((p_body->>'completed')::boolean,completed),
   urgent=coalesce((p_body->>'urgent')::boolean,urgent) where id=p_body->>'mission';
 elsif t in ('block','hours') and v_admin then
  s=(p_body->>'start')::timestamptz;
  e=case when t='hours' then (p_body->>'end')::timestamptz else s+interval '30 minutes' end;
  if s is null or e is null or e<=s or e-s>interval '24 hours' or
   extract(epoch from s)::numeric%1800<>0 or extract(epoch from e)::numeric%1800<>0 then
   raise exception 'Enter up to 24 hours in 30-minute increments.';
  end if;
  if exists(select 1 from generate_series(s,e-interval '30 minutes',interval '30 minutes') stamp
   where stamp+interval '30 minutes'>now()
   and (select count(*) from vh_bookings confirmed where confirmed.location_id=p_body->>'location' and confirmed.status<>'cancelled'
    and confirmed.start_at<stamp+interval '30 minutes' and confirmed.end_at>stamp)
    >case when not block_open then 0 else coalesce(new_limit,(select capacity from vh_locations where id=p_body->>'location')) end) then
   raise exception 'This change would displace existing bookings. Reschedule or cancel them first.';
  end if;
  insert into vh_scheduling_blocks(location_id,start_at,capacity,open)
  select p_body->>'location',stamp,new_limit,block_open
  from generate_series(s,e-interval '30 minutes',interval '30 minutes') stamp
  on conflict(location_id,start_at) do update set capacity=excluded.capacity,open=excluded.open;
 else
  select * into b from vh_bookings where id=(p_body->>'booking')::uuid;
  if b.id is null then raise exception 'Booking is unavailable.'; end if;
  if not v_admin and not exists(select 1 from vh_location_captains where user_id=p_user and location_id=b.location_id) then
   raise exception 'This booking belongs to another location or is restricted.';
  end if;
  if t='cancel' and v_admin then
   if b.status<>'confirmed' then raise exception 'Only confirmed bookings can be cancelled.'; end if;
   update vh_bookings set status='cancelled' where id=b.id;
   perform village_queue('calendar',b.id::text);
  elsif t='reschedule' and v_admin then
   if b.status<>'confirmed' then raise exception 'Only confirmed bookings can be rescheduled.'; end if;
   s=(p_body->>'start')::timestamptz; e=(p_body->>'end')::timestamptz; dest=p_body->>'mission';
   new_loc=village_validate(b.volunteer_id,dest,s,e,b.id);
   update vh_bookings set mission_id=dest,location_id=new_loc,start_at=s,end_at=e,
    calendar_generation=calendar_generation+case when location_id<>new_loc then 1 else 0 end where id=b.id;
   delete from vh_booking_missions where booking_id=b.id;
   insert into vh_booking_missions values(b.id,dest);
   perform village_queue('calendar',b.id::text);
  elsif t='notify' and v_admin then
   if not coalesce((select enabled from vh_notification_consents where volunteer_id=b.volunteer_id),false) or
    (case message_template when 'cancelled' then b.status<>'cancelled'
     when 'thanks' then b.status not in ('checked_out','completed')
     when 'instructions' then b.status not in ('confirmed','checked_in')
     when 'reminder' then b.status<>'confirmed' or b.start_at is null or b.start_at<=now()
     else b.status<>'confirmed' end) then
    raise exception 'This WhatsApp update requires consent and a matching booking status.';
   end if;
   job_subject=b.id::text||case when message_template='booking' then '' else ':'||message_template end;
   if exists(select 1 from vh_integration_outbox where kind='whatsapp' and subject=job_subject and state='running') then
    raise exception 'Delivery is already in progress.';
   end if;
   if exists(select 1 from vh_integration_outbox where kind='whatsapp' and subject=job_subject and error='Delivery uncertain. Check Meta before retrying.')
    and not coalesce((p_body->>'reviewed')::boolean,false) then raise exception 'Review the previous delivery in Meta first.'; end if;
   insert into vh_whatsapp_messages(booking_id,template,status) values(b.id,message_template,'queued')
   on conflict(booking_id,template) do update set status='queued',provider_id=null,updated_at=now();
   perform village_queue('whatsapp',job_subject);
  elsif t='check_in' and b.status='confirmed' then
   insert into vh_attendance_records(booking_id,check_in,captain) values(b.id,now(),p_user);
   update vh_bookings set status='checked_in' where id=b.id;
  elsif t='check_out' and b.status='checked_in' then
   update vh_attendance_records set check_out=now(),updated_at=now(),captain=p_user where booking_id=b.id;
   update vh_bookings set status='checked_out' where id=b.id;
  elsif t='complete' and b.status in ('checked_in','checked_out') then
   update vh_attendance_records set check_out=coalesce(check_out,now()),updated_at=now(),captain=p_user where booking_id=b.id;
   update vh_bookings set status='completed' where id=b.id;
  elsif t='no_show' and b.status='confirmed' then
   insert into vh_attendance_records(booking_id,captain) values(b.id,p_user) on conflict do nothing;
   update vh_bookings set status='no_show' where id=b.id;
  elsif t='correct' and b.status in ('confirmed','completed','no_show','checked_in','checked_out') then
   s=(p_body->>'start')::timestamptz; e=(p_body->>'end')::timestamptz;
   if (s is null and e is not null) or s>now() or e>now() or e<s then raise exception 'Enter valid attendance times.'; end if;
   if s is null then
    delete from vh_attendance_records where booking_id=b.id;
   else
    insert into vh_attendance_records(booking_id,check_in,check_out,captain) values(b.id,s,e,p_user)
     on conflict(booking_id) do update set check_in=s,check_out=e,captain=p_user,updated_at=now();
   end if;
   update vh_bookings set status=case when s is null then 'confirmed' when e is null then 'checked_in' else 'checked_out' end where id=b.id;
  else raise exception 'This action is unavailable for the current booking status.';
  end if;
 end if;
 insert into vh_audit_logs(action,actor,target) values(t,p_user::text,coalesce(b.id::text,p_body->>'location',p_body->>'mission'));
 perform village_queue('sheets','register');
end $$;

create or replace function village_claim(p_kinds text[]) returns setof vh_integration_outbox language plpgsql set search_path=public as $$
begin
 -- A timed-out send may have reached Meta. Never send it again automatically.
 with stale as (
  update vh_integration_outbox set state='failed',error='Delivery uncertain. Check Meta before retrying.'
   where kind='whatsapp' and state='running' and lease_until<now() returning subject
 ) update vh_whatsapp_messages w set status='uncertain',updated_at=now() from stale
  where w.booking_id::text=split_part(stale.subject,':',1) and w.template=coalesce(nullif(split_part(stale.subject,':',2),''),'booking')
  and w.status='queued';
 return query with ready as (
  select kind,subject from vh_integration_outbox
  where kind=any(p_kinds) and run_at<=now() and (state='pending' or (state='running' and kind<>'whatsapp' and lease_until<now()))
  order by run_at,kind limit 1 for update skip locked
 ) update vh_integration_outbox q set state='running',attempts=q.attempts+1,lease_until=now()+interval '5 minutes',lease_id=gen_random_uuid()
 from ready where q.kind=ready.kind and q.subject=ready.subject returning q.*;
end $$;

create or replace function village_finish(p_kind text,p_subject text,p_lease uuid,p_revision int,p_error text,p_terminal boolean)
returns void language sql set search_path=public as $$
 update vh_integration_outbox set
 state=case when revision<>p_revision then 'pending' when p_error is null then 'done'
  when p_terminal or attempts>=6 then 'failed' else 'pending' end,
 attempts=case when revision<>p_revision then 0 else attempts end,
 run_at=case when revision<>p_revision then now() else now()+make_interval(secs=>least(3600,30*power(2,least(attempts,7)))::int) end,
 lease_id=null,lease_until=null,error=case when revision=p_revision then p_error end
 where kind=p_kind and subject=p_subject and lease_id=p_lease;
$$;

create or replace function village_retention() returns int language plpgsql set search_path=public as $$
declare cutoff timestamptz; days int; v uuid; n int:=0;
begin
 perform pg_advisory_xact_lock(982021);
 select value::text::int into days from vh_application_settings where key='retention_days';
 delete from vh_rate where expires<now()-interval '1 day';
 delete from vh_whatsapp_webhook_events where created_at<now()-interval '30 days';
 select max(start_at)+interval '30 minutes'+make_interval(days=>days) into cutoff from vh_scheduling_blocks;
 if cutoff is null or cutoff>=now() then return 0; end if;
 for v in select id from vh_volunteers where not deleted and created_at+make_interval(days=>days)<now() loop
  perform village_privacy('retention',v,'delete'); n=n+1;
 end loop;
 return n;
end $$;

create or replace function village_webhook(p_key text,p_provider text,p_status text) returns void language plpgsql set search_path=public as $$
declare changed int;
begin
 perform pg_advisory_xact_lock(hashtext(p_provider)::bigint);
 insert into vh_whatsapp_webhook_events(event_key,provider_id,status) values(p_key,p_provider,p_status) on conflict do nothing;
 if not found then return; end if;
 update vh_whatsapp_messages set status=p_status,updated_at=now() where provider_id=p_provider and
 case p_status when 'failed' then status in ('accepted','queued','sent') when 'sent' then status in ('accepted','queued')
 when 'delivered' then status in ('accepted','queued','sent','failed') when 'read' then status<>'read' else false end;
 get diagnostics changed=row_count;
 if changed>0 then perform village_queue('sheets','register'); end if;
end $$;

create or replace function village_photo_commit(p_id uuid,p_path text,p_share boolean) returns boolean language plpgsql set search_path=public as $$
declare previous text;
begin
 perform pg_advisory_xact_lock(982021);
 if not exists(select 1 from vh_volunteers where id=p_id and active and not deleted) then
  perform village_queue('storage',p_path); return false;
 end if;
 select path into previous from vh_volunteer_photos where volunteer_id=p_id;
 if previous is not null and previous<>p_path then perform village_queue('storage',previous); end if;
 insert into vh_volunteer_photos(volunteer_id,path) values(p_id,p_path)
 on conflict(volunteer_id) do update set path=excluded.path,created_at=now();
 update vh_volunteers set share_photo=p_share where id=p_id;
 update vh_integration_outbox set run_at=now() where kind='whatsapp' and state='pending' and attempts=0
  and subject in (select id::text from vh_bookings where volunteer_id=p_id);
 for previous in delete from vh_crew_cards where volunteer_id=p_id returning path loop
  perform village_queue('storage',previous);
 end loop;
 perform village_queue('sheets','register');
 return true;
end $$;

create or replace function village_card_commit(p_id uuid,p_variant text,p_source text,p_path text) returns boolean language plpgsql set search_path=public as $$
declare previous text; source_path text; v vh_volunteers;
begin
 perform pg_advisory_xact_lock(982021);
 select * into v from vh_volunteers where id=p_id;
 if p_variant='pass' or p_variant like 'pass:%' or (p_variant='story' and v.share_photo) then select path into source_path from vh_volunteer_photos where volunteer_id=p_id; end if;
 if v.id is null or v.deleted or (p_variant not in ('pass','story') and not exists(
  select 1 from vh_bookings where volunteer_id=p_id and 'pass:'||id::text=p_variant
 )) or source_path is distinct from p_source then
  perform village_queue('storage',p_path); return false;
 end if;
 select path into previous from vh_crew_cards where volunteer_id=p_id and variant=p_variant;
 if previous is not null and previous<>p_path then perform village_queue('storage',previous); end if;
 insert into vh_crew_cards values(p_id,p_variant,p_path) on conflict(volunteer_id,variant) do update set path=excluded.path;
 if previous is distinct from p_path then perform village_queue('sheets','register'); end if;
 return true;
end $$;

create or replace function village_whatsapp_allowed(p_id uuid,p_template text default 'booking') returns boolean language sql set search_path=public as $$
 select exists(select 1 from vh_bookings b join vh_volunteers v on v.id=b.volunteer_id
 join vh_notification_consents n on n.volunteer_id=v.id join vh_whatsapp_messages w on w.booking_id=b.id
 where b.id=p_id and w.template=p_template and v.active and not v.deleted and n.enabled and w.status='queued'
 and case p_template when 'cancelled' then b.status='cancelled'
   when 'thanks' then b.status in ('checked_out','completed')
   when 'instructions' then b.status in ('confirmed','checked_in')
   when 'reminder' then b.status='confirmed' and b.start_at>now()
   else b.status='confirmed' end);
$$;

create or replace function village_whatsapp_accept(p_id uuid,p_provider text,p_template text default 'booking') returns void language plpgsql set search_path=public as $$
declare state_value text;
begin
 perform pg_advisory_xact_lock(hashtext(p_provider)::bigint);
 select status into state_value from vh_whatsapp_webhook_events where provider_id=p_provider
 order by case status when 'read' then 4 when 'delivered' then 3 when 'failed' then 2 else 1 end desc limit 1;
 update vh_whatsapp_messages set provider_id=p_provider,status=coalesce(state_value,'accepted'),updated_at=now()
  where booking_id=p_id and template=p_template and provider_id is null;
 perform village_queue('sheets','register');
end $$;

notify pgrst, 'reload schema';
