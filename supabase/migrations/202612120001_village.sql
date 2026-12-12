create sequence village_crew_number;
create sequence village_booking_number;
create table locations (
 id text primary key, name text not null, locality text not null default '', address text, maps text,
 color text not null check(color ~ '^#[0-9A-Fa-f]{6}$'), icon text not null, captain text, captain_phone text,
 capacity int not null check(capacity>0), remote boolean not null default false, active boolean not null default true,
 instructions text, group_url text
);
create table missions (
 id text primary key, location_id text not null references locations, name text not null, description text not null,
 designation text not null, icon text not null, capacity int not null check(capacity>0),
 urgent boolean not null default false, completed boolean not null default false, notes text
);
create table scheduling_blocks (
 location_id text references locations, start_at timestamptz, capacity int check(capacity>0),
 open boolean not null default true, primary key(location_id,start_at),
 check(extract(epoch from start_at)::numeric % 1800=0)
);
create table application_settings (key text primary key, value jsonb not null);
insert into application_settings values ('retention_days','30'),('travel_default_minutes','45');
create table travel_buffers (origin text references locations, destination text references locations,
 minutes int not null check(minutes between 0 and 360), primary key(origin,destination));
create table volunteers (
 id uuid primary key default gen_random_uuid(), number bigint unique not null default nextval('village_crew_number'),
 name text not null check(length(name) between 1 and 90), phone text,
 designation text not null check(length(designation) between 1 and 65), token_hash text unique,
 notes text, skills text, extra text, share_photo boolean not null default false,
 created_at timestamptz not null default now(), active boolean not null default true, deleted boolean not null default false
);
create index volunteers_phone_idx on volunteers(phone);
create table volunteer_photos (volunteer_id uuid primary key references volunteers, path text not null, created_at timestamptz not null default now());
create table notification_consents (volunteer_id uuid primary key references volunteers, enabled boolean not null, updated_at timestamptz not null default now());
create table bookings (
 id uuid primary key default gen_random_uuid(), number bigint unique not null default nextval('village_booking_number'),
 volunteer_id uuid not null references volunteers, mission_id text not null references missions, location_id text not null references locations,
 start_at timestamptz, end_at timestamptz, status text not null default 'confirmed'
 check(status in ('confirmed','checked_in','checked_out','completed','no_show','cancelled')),
 created_at timestamptz not null default now(), calendar_generation int not null default 0,
 check((start_at is null and end_at is null) or (start_at is not null and end_at is not null and end_at>start_at))
);
create index bookings_location_time_idx on bookings(location_id,start_at,end_at) where status<>'cancelled';
create index bookings_mission_idx on bookings(mission_id,start_at);
create index bookings_volunteer_idx on bookings(volunteer_id,start_at);
create index bookings_status_idx on bookings(status,start_at);
create table booking_missions (booking_id uuid references bookings on delete cascade, mission_id text references missions, primary key(booking_id,mission_id));
create table booking_requests (request_id uuid primary key, token_hash text not null, fingerprint text not null, volunteer_id uuid not null references volunteers);
create table crew_cards (volunteer_id uuid references volunteers, variant text, path text not null, primary key(volunteer_id,variant));
create table location_captains (user_id uuid, location_id text references locations, primary key(user_id,location_id));
create table village_admins (user_id uuid primary key);
create table attendance_records (
 booking_id uuid primary key references bookings, check_in timestamptz, check_out timestamptz,
 captain uuid not null, updated_at timestamptz not null default now(),
 check(check_out is null or (check_in is not null and check_out>=check_in))
);
create table whatsapp_messages (booking_id uuid references bookings, template text default 'booking'
 check(template in ('booking','reminder','instructions','rescheduled','cancelled','thanks')), provider_id text unique,
 status text not null, updated_at timestamptz not null default now(),primary key(booking_id,template));
create table whatsapp_webhook_events (event_key text primary key, provider_id text not null, status text not null, created_at timestamptz default now());
create table calendar_sync (booking_id uuid primary key references bookings, calendar_id text not null, event_id text not null, event_exists boolean not null default false);
create table sheets_sync (register text primary key, synced_at timestamptz not null default now());
create table integration_outbox (
 kind text, subject text, revision int not null default 1, attempts int not null default 0,
 state text not null default 'pending', run_at timestamptz not null default now(), lease_until timestamptz, lease_id uuid,
 error text, primary key(kind,subject)
);
create index integration_ready_idx on integration_outbox(run_at,state);
create table audit_logs (id bigint generated always as identity primary key, action text not null, actor text, target text, created_at timestamptz not null default now());
create table village_rate (bucket text primary key, used int not null, expires timestamptz not null);

do $$ declare t text; begin
 foreach t in array array['locations','missions','scheduling_blocks','application_settings','travel_buffers','volunteers','volunteer_photos','notification_consents','bookings','booking_missions','booking_requests','crew_cards','location_captains','village_admins','attendance_records','whatsapp_messages','whatsapp_webhook_events','calendar_sync','sheets_sync','integration_outbox','audit_logs','village_rate'] loop
  execute format('alter table public.%I enable row level security',t);
  if exists(select 1 from pg_roles where rolname='anon') then
   execute format('revoke all on public.%I from anon,authenticated',t);
   execute format('grant select,insert,update,delete on public.%I to service_role',t);
  end if;
 end loop;
end $$;
do $$ begin if exists(select 1 from pg_roles where rolname='service_role') then
 grant usage,select on sequence village_crew_number,village_booking_number,audit_logs_id_seq to service_role;
end if; end $$;

create function village_queue(p_kind text,p_subject text) returns void language sql set search_path=public as $$
 insert into integration_outbox(kind,subject) values(p_kind,p_subject)
 on conflict(kind,subject) do update set revision=integration_outbox.revision+1,
 state=case when integration_outbox.state='running' then 'running' else 'pending' end,
 attempts=case when integration_outbox.state='running' then integration_outbox.attempts else 0 end,run_at=now(),error=null;
$$;

create function village_catalogue() returns jsonb language sql set search_path=public as $$
 select jsonb_build_object(
 'locations',coalesce((select jsonb_agg(to_jsonb(l)-array['address','maps','captain','captain_phone','instructions','group_url','active'] order by id) from locations l where active),'[]'),
 'missions',coalesce((select jsonb_agg(to_jsonb(m)-array['notes','completed'] order by m.id) from missions m join locations l on l.id=m.location_id where not m.completed and l.active),'[]'),
 'days',coalesce((select jsonb_agg(local_date order by local_date) from (select distinct (b.start_at at time zone 'Asia/Kolkata')::date as local_date from scheduling_blocks b join locations l on l.id=b.location_id where l.active) d),'[]'),
 'slots',coalesce((select jsonb_object_agg(m.id,coalesce((select jsonb_agg(jsonb_build_object(
   'start',b.start_at,'end',b.start_at+interval '30 minutes','remaining',greatest(0,q.remaining),'state',
   case when not b.open then 'closed' when b.start_at<=now() then 'elapsed' when q.remaining<=0 then 'full'
   when q.remaining=1 then 'limited' when m.urgent then 'urgent' else 'available' end) order by b.start_at)
   from scheduling_blocks b cross join lateral (
    select least(least(l.capacity,coalesce(b.capacity,l.capacity))-count(*)::int,
    m.capacity-count(*) filter(where r.mission_id=m.id)::int) remaining
    from bookings r where r.location_id=l.id and r.status<>'cancelled' and r.start_at<b.start_at+interval '30 minutes' and r.end_at>b.start_at
   ) q where b.location_id=l.id),'[]')) from missions m join locations l on l.id=m.location_id where l.active and not m.completed),'{}'));
$$;

create function village_validate(p_volunteer uuid,p_mission text,p_start timestamptz,p_end timestamptz,p_ignore uuid default null) returns text
language plpgsql set search_path=public as $$
declare l locations; m missions; block scheduling_blocks; stamp timestamptz; other record; loc_count int; mission_count int; gap int;
begin
 select * into m from missions where id=p_mission;
 select * into l from locations where id=m.location_id;
 if m.id is null or m.completed or not coalesce(l.active,false) then raise exception 'This mission has closed.'; end if;
 if p_start is null and p_end is null and l.remote then
  if exists(select 1 from bookings where volunteer_id=p_volunteer and mission_id=m.id and start_at is null and status<>'cancelled' and id is distinct from p_ignore) then
   raise exception 'You already have flexible availability for this mission.';
  end if;
  return l.id;
 end if;
 if p_start is null or p_end is null or p_start<=clock_timestamp() or p_end<=p_start or p_end-p_start>interval '12 hours'
  or extract(epoch from p_start)::numeric%1800<>0 or extract(epoch from p_end)::numeric%1800<>0 then
  raise exception 'Choose a future block in 30-minute increments.';
 end if;
 for other in select b.*, loc.remote from bookings b join locations loc on loc.id=b.location_id
  join volunteers booked_volunteer on booked_volunteer.id=b.volunteer_id
  where (b.volunteer_id=p_volunteer or booked_volunteer.phone=(select phone from volunteers where id=p_volunteer))
  and b.status<>'cancelled' and b.id is distinct from p_ignore and b.start_at is not null loop
  if p_start<other.end_at and p_end>other.start_at then raise exception 'These bookings overlap.'; end if;
  if not l.remote and not other.remote and l.id<>other.location_id then
   select coalesce((select minutes from travel_buffers where
    origin=case when p_start>=other.end_at then other.location_id else l.id end
    and destination=case when p_start>=other.end_at then l.id else other.location_id end),
    (select value::text::int from application_settings where key='travel_default_minutes'),45) into gap;
   if greatest(p_start-other.end_at,other.start_at-p_end)<make_interval(mins=>gap) then
    raise exception 'Leave % minutes to travel between these locations.',gap;
   end if;
  end if;
 end loop;
 for stamp in select generate_series(p_start,p_end-interval '30 minutes',interval '30 minutes') loop
  select * into block from scheduling_blocks where location_id=l.id and start_at=stamp and open;
  if block.start_at is null then raise exception 'Part of this time block is closed.'; end if;
  select count(*),count(*) filter(where mission_id=m.id) into loc_count,mission_count from bookings
   where location_id=l.id and id is distinct from p_ignore and status<>'cancelled' and start_at<stamp+interval '30 minutes' and end_at>stamp;
  if loc_count>=least(l.capacity,coalesce(block.capacity,l.capacity)) or mission_count>=m.capacity then
   raise exception 'That time just filled up. Please choose another slot.';
  end if;
 end loop;
 return l.id;
end $$;

create function village_crew(p_hash text,p_id uuid default null) returns jsonb language sql set search_path=public as $$
 select jsonb_build_object('id',v.id,'number','VLG-'||lpad(v.number::text,greatest(4,length(v.number::text)),'0'),
 'name',v.name,'designation',v.designation,'photo',exists(select 1 from volunteer_photos where volunteer_id=v.id),
 'sharePhoto',v.share_photo,'consent',coalesce(n.enabled,false),'bookings',coalesce((
 select jsonb_agg(jsonb_build_object('id',b.id,'number',b.number,'mission',m.name,
 'location',l.name,'locationId',l.id,'color',l.color,'start',b.start_at,'end',b.end_at,'status',b.status,
 'address',case when b.status<>'cancelled' then l.address end,'maps',case when b.status<>'cancelled' then l.maps end,
 'instructions',case when b.status<>'cancelled' then l.instructions end,'group',case when b.status<>'cancelled' then l.group_url end,
 'calendarId',case when cs.event_exists then cs.event_id end,'whatsapp',w.status) order by b.start_at nulls last,b.number)
 from bookings b join missions m on m.id=b.mission_id join locations l on l.id=b.location_id
 left join calendar_sync cs on cs.booking_id=b.id left join whatsapp_messages w on w.booking_id=b.id and w.template='booking' where b.volunteer_id=v.id
 ),'[]')) from volunteers v left join notification_consents n on n.volunteer_id=v.id
 where not v.deleted and ((p_hash is not null and v.active and v.token_hash=p_hash) or v.id=p_id);
$$;

create function village_reserve(p_hash text,p_request uuid,p_fingerprint text,p_body jsonb,p_returning boolean,p_whatsapp boolean)
returns jsonb language plpgsql set search_path=public as $$
declare v volunteers; r booking_requests; item jsonb; b bookings; loc text; phone_value text; s timestamptz; e timestamptz; consent boolean;
begin
 perform pg_advisory_xact_lock(982021);
 select * into r from booking_requests where request_id=p_request;
 if found then
  if r.token_hash<>p_hash or r.fingerprint<>p_fingerprint then raise exception 'This registration was already submitted. Refresh and make a new selection.'; end if;
  return village_crew(p_hash);
 end if;
 if jsonb_typeof(p_body->'bookings') is distinct from 'array' or jsonb_array_length(p_body->'bookings') not between 1 and 12 then
  raise exception 'Choose between one and twelve bookings.'; end if;
 if p_returning then
  select * into v from volunteers where active and not deleted and token_hash=p_hash;
  if v.id is null then raise exception 'This management link has expired.'; end if;
  select enabled into consent from notification_consents where volunteer_id=v.id;
 else
  phone_value=p_body->>'phone';
  if phone_value is null or phone_value !~ '^\+[1-9][0-9]{6,14}$' then raise exception 'Enter a valid WhatsApp number.'; end if;
  -- A shared household number can be registered independently. It never grants profile access.
  insert into volunteers(name,phone,designation,token_hash,notes,skills,extra,share_photo)
  values(p_body->>'name',phone_value,p_body->>'designation',p_hash,p_body->>'notes',p_body->>'skills',p_body->>'extra',
   coalesce((p_body->>'sharePhoto')::boolean,false)) returning * into v;
  consent=coalesce((p_body->>'consent')::boolean,false);
  insert into notification_consents values(v.id,consent,now());
 end if;
 for item in select * from jsonb_array_elements(p_body->'bookings') loop
  s=(item->>'start')::timestamptz; e=(item->>'end')::timestamptz;
  loc=village_validate(v.id,item->>'mission',s,e);
  insert into bookings(volunteer_id,mission_id,location_id,start_at,end_at)
   values(v.id,item->>'mission',loc,s,e) returning * into b;
  insert into booking_missions values(b.id,b.mission_id);
  if s is not null then perform village_queue('calendar',b.id::text); end if;
  insert into whatsapp_messages(booking_id,status) values(b.id,case when not p_whatsapp then 'not_configured' when not consent then 'awaiting_consent' else 'queued' end);
  if p_whatsapp and consent then
   perform village_queue('whatsapp',b.id::text);
   if coalesce((p_body->>'photoPending')::boolean,false) then
    update integration_outbox set run_at=now()+interval '90 seconds' where kind='whatsapp' and subject=b.id::text;
   end if;
  end if;
 end loop;
 insert into booking_requests values(p_request,p_hash,p_fingerprint,v.id);
 insert into audit_logs(action,actor,target) values('reserve','volunteer',v.id::text);
 perform village_queue('sheets','register');
 return village_crew(p_hash);
end $$;

create function village_rate_limit(p_bucket text,p_limit int) returns boolean language sql set search_path=public as $$
 insert into village_rate values(p_bucket,1,now()+interval '10 minutes')
 on conflict(bucket) do update set used=case when village_rate.expires<now() then 1 else village_rate.used+1 end,
 expires=case when village_rate.expires<now() then now()+interval '10 minutes' else village_rate.expires end
 returning used<=p_limit;
$$;
