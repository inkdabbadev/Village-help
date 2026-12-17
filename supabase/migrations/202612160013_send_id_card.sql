-- Everyone who joins gets their crew ID card on WhatsApp. The sign-up form says so next to the number.
-- Reminders, changes and later bookings still need the optional tick box.
alter table public.vh_whatsapp_messages add column id_card boolean not null default false;

-- Turning WhatsApp off, or leaving, also stops a card that hasn't gone out yet.
create function public.village_stop_card() returns trigger language plpgsql set search_path=public as $$
begin
 update vh_whatsapp_messages set id_card=false where id_card and booking_id in (select id from vh_bookings where volunteer_id=new.volunteer_id);
 return new;
end $$;
create trigger vh_stop_card after update on public.vh_notification_consents for each row when (not new.enabled) execute function public.village_stop_card();

create or replace function public.village_reserve(p_hash text,p_request uuid,p_fingerprint text,p_body jsonb,p_returning boolean,p_whatsapp boolean)
returns jsonb language plpgsql set search_path=public as $$
declare v vh_volunteers; r vh_booking_requests; item jsonb; b vh_bookings; loc text; phone_value text; s timestamptz; e timestamptz; consent boolean; card uuid;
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
  insert into vh_whatsapp_messages(booking_id,status) values(b.id,case when not p_whatsapp then 'not_configured' when consent or not p_returning then 'on_card' else 'awaiting_consent' end);
 end loop;
 insert into vh_booking_requests values(p_request,p_hash,p_fingerprint,v.id);
 -- One message per sign-up, however many timings it has. It lists them all.
 if p_whatsapp and (consent or not p_returning) then
  select own.id into card from vh_bookings own join vh_whatsapp_messages w on w.booking_id=own.id and w.status='on_card'
   where own.volunteer_id=v.id and w.provider_id is null and own.created_at=now() order by own.start_at nulls last,own.number limit 1;
  update vh_whatsapp_messages set status='queued',id_card=not p_returning where booking_id=card and template='booking';
  perform village_queue('whatsapp',card::text);
  -- Give the portrait time to arrive. Saving it releases the card at once.
  if coalesce((p_body->>'photoPending')::boolean,false) then
   update vh_integration_outbox set run_at=now()+interval '30 seconds' where kind='whatsapp' and subject=card::text;
  end if;
 end if;
 insert into vh_audit_logs(action,actor,target) values('reserve','volunteer',v.id::text);
 perform village_queue('sheets','register');
 return village_crew(p_hash);
end $$;

create or replace function public.village_staff_action(p_user uuid,p_body jsonb) returns void language plpgsql set search_path=public as $$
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
   if not (coalesce((select enabled from vh_notification_consents where volunteer_id=b.volunteer_id),false) or (message_template='booking' and
     exists(select 1 from vh_whatsapp_messages where booking_id=b.id and template='booking' and id_card))) or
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

create or replace function public.village_whatsapp_allowed(p_id uuid,p_template text default 'booking') returns boolean language sql set search_path=public as $$
 select exists(select 1 from vh_bookings b join vh_volunteers v on v.id=b.volunteer_id
 join vh_notification_consents n on n.volunteer_id=v.id join vh_whatsapp_messages w on w.booking_id=b.id
 where b.id=p_id and w.template=p_template and v.active and not v.deleted and (n.enabled or (w.id_card and p_template='booking')) and w.status='queued'
 and case p_template when 'cancelled' then b.status='cancelled'
   when 'thanks' then b.status in ('checked_out','completed')
   when 'instructions' then b.status in ('confirmed','checked_in')
   when 'reminder' then b.status='confirmed' and b.start_at>now()
   else b.status='confirmed' end);
$$;

revoke all on function public.village_stop_card() from public;
do $$ begin
 if exists(select 1 from pg_roles where rolname='anon') then
  revoke all on function public.village_stop_card() from anon,authenticated;
  grant execute on function public.village_stop_card() to service_role;
 end if;
end $$;
notify pgrst, 'reload schema';
