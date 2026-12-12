create function village_role(p_user uuid) returns jsonb language sql set search_path=public as $$
 select jsonb_build_object('admin',exists(select 1 from village_admins where user_id=p_user),
 'locations',coalesce((select jsonb_agg(location_id) from location_captains where user_id=p_user),'[]'));
$$;

create function village_staff(p_user uuid,p_search text default null,p_booking uuid default null) returns jsonb
language plpgsql set search_path=public as $$
declare is_admin boolean; ids text[];
begin
 select exists(select 1 from village_admins where user_id=p_user) into is_admin;
 select array_agg(location_id) into ids from location_captains where user_id=p_user;
 if not is_admin and ids is null then raise exception 'Staff access is required.'; end if;
 return jsonb_build_object('admin',is_admin,
 'locations',coalesce((select jsonb_agg(case when is_admin then to_jsonb(l)
  else to_jsonb(l)-array['address','maps','group_url','instructions'] end order by id) from locations l where is_admin or l.id=any(ids)),'[]'),
 'missions',coalesce((select jsonb_agg(to_jsonb(m) order by id) from missions m where is_admin or m.location_id=any(ids)),'[]'),
 'bookings',coalesce((select jsonb_agg(jsonb_build_object(
 'id',b.id,'number',b.number,'name',v.name,'crewId',v.id,'crew','VLG-'||lpad(v.number::text,greatest(4,length(v.number::text)),'0'),
 'designation',v.designation,'phone',case when is_admin then v.phone end,'photo',vp.path is not null,
 'mission',m.name,'missionId',m.id,'location',l.name,'locationId',l.id,'color',l.color,
 'start',b.start_at,'end',b.end_at,'status',b.status,'in',a.check_in,'out',a.check_out,'captain',a.captain,
 'whatsapp',w.status,'active',v.active,'notes',case when is_admin then v.notes end,
 'skills',case when is_admin then v.skills end,'extra',case when is_admin then v.extra end,'messages',case when is_admin then coalesce((
  select jsonb_object_agg(mw.template,mw.status) from whatsapp_messages mw where mw.booking_id=b.id
 ),'{}') else '{}'::jsonb end
 ) order by b.start_at nulls last,b.number)
 from bookings b join volunteers v on v.id=b.volunteer_id join missions m on m.id=b.mission_id join locations l on l.id=b.location_id
 left join volunteer_photos vp on vp.volunteer_id=v.id left join attendance_records a on a.booking_id=b.id
 left join whatsapp_messages w on w.booking_id=b.id and w.template='booking'
 where (is_admin or b.location_id=any(ids)) and not v.deleted and (p_booking is null or b.id=p_booking)
 and (p_search is null or upper(trim(p_search))='VLG-'||lpad(v.number::text,greatest(4,length(v.number::text)),'0'))),'[]'),
 'jobs',case when is_admin then coalesce((select jsonb_agg(to_jsonb(q)-array['lease_id','lease_until','subject'] order by run_at desc)
 from integration_outbox q where state in ('pending','failed','running')),'[]') else '[]'::jsonb end);
end $$;

create function village_privacy(p_actor text,p_id uuid,p_action text,p_value boolean default null) returns void
language plpgsql set search_path=public as $$
declare path_value text; b bookings;
begin
 perform pg_advisory_xact_lock(982021);
 if not exists(select 1 from volunteers where id=p_id and not deleted) then raise exception 'Crew member is unavailable.'; end if;
 if p_action in ('photo','delete') then
  delete from volunteer_photos where volunteer_id=p_id returning path into path_value;
  if path_value is not null then perform village_queue('storage',path_value); end if;
  for path_value in delete from crew_cards where volunteer_id=p_id returning path loop
   perform village_queue('storage',path_value);
  end loop;
  update volunteers set share_photo=false where id=p_id;
 end if;
 if p_action in ('delete','deactivate','consent') then
  update notification_consents set enabled=case when p_action='consent' then coalesce(p_value,false) else false end,updated_at=now() where volunteer_id=p_id;
  if p_action<>'consent' or not coalesce(p_value,false) then
   update whatsapp_messages set status='awaiting_consent',updated_at=now()
    where status='queued' and booking_id in (select id from bookings where volunteer_id=p_id);
  end if;
 end if;
 if p_action in ('delete','deactivate') then
  update volunteers set active=false where id=p_id;
  for b in update bookings set status='cancelled' where volunteer_id=p_id and status in ('confirmed','checked_in','checked_out') returning * loop
   perform village_queue('calendar',b.id::text);
  end loop;
 end if;
 if p_action='delete' then
  update volunteers set deleted=true, name='Deleted',designation='Deleted',phone=null,token_hash=null,notes=null,skills=null,extra=null where id=p_id;
  delete from booking_requests where volunteer_id=p_id;
  delete from whatsapp_webhook_events where provider_id in
   (select w.provider_id from whatsapp_messages w join bookings owned on owned.id=w.booking_id where owned.volunteer_id=p_id);
  delete from whatsapp_messages where booking_id in (select id from bookings where volunteer_id=p_id);
  for b in select * from bookings where volunteer_id=p_id loop perform village_queue('calendar',b.id::text); end loop;
 end if;
 insert into audit_logs(action,actor,target) values(p_action,p_actor,p_id::text);
 perform village_queue('sheets','register');
end $$;

create function village_staff_action(p_user uuid,p_body jsonb) returns void language plpgsql set search_path=public as $$
declare v_admin boolean; b bookings; t text:=p_body->>'action'; new_loc text; s timestamptz; e timestamptz; dest text;
 new_limit int:=(p_body->>'capacity')::int; block_open boolean:=(p_body->>'open')::boolean;
 message_template text:=coalesce(p_body->>'notification','booking'); job_subject text;
begin
 perform pg_advisory_xact_lock(982021);
 select exists(select 1 from village_admins where user_id=p_user) into v_admin;
 if t in ('photo','deactivate','delete') and v_admin then
  perform village_privacy(p_user::text,(p_body->>'crew')::uuid,t); return;
 end if;
 if t='retry' and v_admin then
  update integration_outbox set state='pending',attempts=0,run_at=now(),error=null
   where state='failed' and kind<>'whatsapp';
  return;
 end if;
 if t='capacity' and v_admin then
  if exists(select 1 from scheduling_blocks sb where sb.location_id=p_body->>'location' and sb.start_at+interval '30 minutes'>now()
   and (select count(*) from bookings confirmed where confirmed.location_id=sb.location_id and confirmed.status<>'cancelled'
    and confirmed.start_at<sb.start_at+interval '30 minutes' and confirmed.end_at>sb.start_at)>new_limit) then
   raise exception 'Existing bookings exceed this limit. Reschedule or cancel them before reducing capacity.';
  end if;
  update locations set capacity=new_limit where id=p_body->>'location';
 elsif t='location' and v_admin then
  update locations set name=p_body->>'name',locality=coalesce(p_body->>'locality',''),address=nullif(p_body->>'address',''),
   maps=nullif(p_body->>'maps',''),captain=nullif(p_body->>'captain',''),captain_phone=nullif(p_body->>'captainPhone',''),
   instructions=nullif(p_body->>'instructions',''),group_url=nullif(p_body->>'group',''),
   color=p_body->>'color',icon=p_body->>'icon',active=(p_body->>'active')::boolean where id=p_body->>'location';
 elsif t='mission' and v_admin then
  if new_limit is not null and exists(select 1 from bookings planned where planned.mission_id=p_body->>'mission'
   and planned.end_at>now() and planned.status<>'cancelled' and
   (select count(*) from bookings confirmed where confirmed.mission_id=planned.mission_id and confirmed.status<>'cancelled'
    and confirmed.start_at<=planned.start_at and confirmed.end_at>planned.start_at)>new_limit) then
   raise exception 'Existing bookings exceed this mission limit.';
  end if;
  update missions set capacity=coalesce(new_limit,capacity),completed=coalesce((p_body->>'completed')::boolean,completed),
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
   and (select count(*) from bookings confirmed where confirmed.location_id=p_body->>'location' and confirmed.status<>'cancelled'
    and confirmed.start_at<stamp+interval '30 minutes' and confirmed.end_at>stamp)
    >case when not block_open then 0 else coalesce(new_limit,(select capacity from locations where id=p_body->>'location')) end) then
   raise exception 'This change would displace existing bookings. Reschedule or cancel them first.';
  end if;
  insert into scheduling_blocks(location_id,start_at,capacity,open)
  select p_body->>'location',stamp,new_limit,block_open
  from generate_series(s,e-interval '30 minutes',interval '30 minutes') stamp
  on conflict(location_id,start_at) do update set capacity=excluded.capacity,open=excluded.open;
 else
  select * into b from bookings where id=(p_body->>'booking')::uuid;
  if b.id is null then raise exception 'Booking is unavailable.'; end if;
  if not v_admin and not exists(select 1 from location_captains where user_id=p_user and location_id=b.location_id) then
   raise exception 'This booking belongs to another location or is restricted.';
  end if;
  if t='cancel' and v_admin then
   if b.status<>'confirmed' then raise exception 'Only confirmed bookings can be cancelled.'; end if;
   update bookings set status='cancelled' where id=b.id;
   perform village_queue('calendar',b.id::text);
  elsif t='reschedule' and v_admin then
   if b.status<>'confirmed' then raise exception 'Only confirmed bookings can be rescheduled.'; end if;
   s=(p_body->>'start')::timestamptz; e=(p_body->>'end')::timestamptz; dest=p_body->>'mission';
   new_loc=village_validate(b.volunteer_id,dest,s,e,b.id);
   update bookings set mission_id=dest,location_id=new_loc,start_at=s,end_at=e,
    calendar_generation=calendar_generation+case when location_id<>new_loc then 1 else 0 end where id=b.id;
   delete from booking_missions where booking_id=b.id;
   insert into booking_missions values(b.id,dest);
   perform village_queue('calendar',b.id::text);
  elsif t='notify' and v_admin then
   if not coalesce((select enabled from notification_consents where volunteer_id=b.volunteer_id),false) or
    (case message_template when 'cancelled' then b.status<>'cancelled'
     when 'thanks' then b.status not in ('checked_out','completed')
     when 'instructions' then b.status not in ('confirmed','checked_in')
     when 'reminder' then b.status<>'confirmed' or b.start_at is null or b.start_at<=now()
     else b.status<>'confirmed' end) then
    raise exception 'This WhatsApp update requires consent and a matching booking status.';
   end if;
   job_subject=b.id::text||case when message_template='booking' then '' else ':'||message_template end;
   if exists(select 1 from integration_outbox where kind='whatsapp' and subject=job_subject and state='running') then
    raise exception 'Delivery is already in progress.';
   end if;
   if exists(select 1 from integration_outbox where kind='whatsapp' and subject=job_subject and error='Delivery uncertain. Check Meta before retrying.')
    and not coalesce((p_body->>'reviewed')::boolean,false) then raise exception 'Review the previous delivery in Meta first.'; end if;
   insert into whatsapp_messages(booking_id,template,status) values(b.id,message_template,'queued')
   on conflict(booking_id,template) do update set status='queued',provider_id=null,updated_at=now();
   perform village_queue('whatsapp',job_subject);
  elsif t='check_in' and b.status='confirmed' then
   insert into attendance_records(booking_id,check_in,captain) values(b.id,now(),p_user);
   update bookings set status='checked_in' where id=b.id;
  elsif t='check_out' and b.status='checked_in' then
   update attendance_records set check_out=now(),updated_at=now(),captain=p_user where booking_id=b.id;
   update bookings set status='checked_out' where id=b.id;
  elsif t='complete' and b.status in ('checked_in','checked_out') then
   update attendance_records set check_out=coalesce(check_out,now()),updated_at=now(),captain=p_user where booking_id=b.id;
   update bookings set status='completed' where id=b.id;
  elsif t='no_show' and b.status='confirmed' then
   insert into attendance_records(booking_id,captain) values(b.id,p_user) on conflict do nothing;
   update bookings set status='no_show' where id=b.id;
  elsif t='correct' and b.status in ('confirmed','completed','no_show','checked_in','checked_out') then
   s=(p_body->>'start')::timestamptz; e=(p_body->>'end')::timestamptz;
   if (s is null and e is not null) or s>now() or e>now() or e<s then raise exception 'Enter valid attendance times.'; end if;
   if s is null then
    delete from attendance_records where booking_id=b.id;
   else
    insert into attendance_records(booking_id,check_in,check_out,captain) values(b.id,s,e,p_user)
     on conflict(booking_id) do update set check_in=s,check_out=e,captain=p_user,updated_at=now();
   end if;
   update bookings set status=case when s is null then 'confirmed' when e is null then 'checked_in' else 'checked_out' end where id=b.id;
  else raise exception 'This action is unavailable for the current booking status.';
  end if;
 end if;
 insert into audit_logs(action,actor,target) values(t,p_user::text,coalesce(b.id::text,p_body->>'location',p_body->>'mission'));
 perform village_queue('sheets','register');
end $$;

create function village_claim(p_kinds text[]) returns setof integration_outbox language plpgsql set search_path=public as $$
begin
 -- A timed-out send may have reached Meta. Never send it again automatically.
 with stale as (
  update integration_outbox set state='failed',error='Delivery uncertain. Check Meta before retrying.'
   where kind='whatsapp' and state='running' and lease_until<now() returning subject
 ) update whatsapp_messages w set status='uncertain',updated_at=now() from stale
  where w.booking_id::text=split_part(stale.subject,':',1) and w.template=coalesce(nullif(split_part(stale.subject,':',2),''),'booking')
  and w.status='queued';
 return query with ready as (
  select kind,subject from integration_outbox
  where kind=any(p_kinds) and run_at<=now() and (state='pending' or (state='running' and kind<>'whatsapp' and lease_until<now()))
  order by run_at,kind limit 1 for update skip locked
 ) update integration_outbox q set state='running',attempts=q.attempts+1,lease_until=now()+interval '5 minutes',lease_id=gen_random_uuid()
 from ready where q.kind=ready.kind and q.subject=ready.subject returning q.*;
end $$;

create function village_finish(p_kind text,p_subject text,p_lease uuid,p_revision int,p_error text,p_terminal boolean)
returns void language sql set search_path=public as $$
 update integration_outbox set
 state=case when revision<>p_revision then 'pending' when p_error is null then 'done'
  when p_terminal or attempts>=6 then 'failed' else 'pending' end,
 attempts=case when revision<>p_revision then 0 else attempts end,
 run_at=case when revision<>p_revision then now() else now()+make_interval(secs=>least(3600,30*power(2,least(attempts,7)))::int) end,
 lease_id=null,lease_until=null,error=case when revision=p_revision then p_error end
 where kind=p_kind and subject=p_subject and lease_id=p_lease;
$$;

create function village_retention() returns int language plpgsql set search_path=public as $$
declare cutoff timestamptz; days int; v uuid; n int:=0;
begin
 perform pg_advisory_xact_lock(982021);
 select value::text::int into days from application_settings where key='retention_days';
 delete from village_rate where expires<now()-interval '1 day';
 delete from whatsapp_webhook_events where created_at<now()-interval '30 days';
 select max(start_at)+interval '30 minutes'+make_interval(days=>days) into cutoff from scheduling_blocks;
 if cutoff is null or cutoff>=now() then return 0; end if;
 for v in select id from volunteers where not deleted and created_at+make_interval(days=>days)<now() loop
  perform village_privacy('retention',v,'delete'); n=n+1;
 end loop;
 return n;
end $$;

create function village_webhook(p_key text,p_provider text,p_status text) returns void language plpgsql set search_path=public as $$
declare changed int;
begin
 insert into whatsapp_webhook_events(event_key,provider_id,status) values(p_key,p_provider,p_status) on conflict do nothing;
 if not found then return; end if;
 update whatsapp_messages set status=p_status,updated_at=now() where provider_id=p_provider and
 case p_status when 'failed' then status in ('accepted','queued','sent') when 'sent' then status in ('accepted','queued')
 when 'delivered' then status in ('accepted','queued','sent','failed') when 'read' then status<>'read' else false end;
 get diagnostics changed=row_count;
 if changed>0 then perform village_queue('sheets','register'); end if;
end $$;

do $$ declare p record; begin
 for p in select oid::regprocedure as fn from pg_proc where pronamespace='public'::regnamespace and proname like 'village_%' loop
  execute format('revoke all on function %s from public',p.fn);
  if exists(select 1 from pg_roles where rolname='anon') then
   execute format('revoke all on function %s from anon,authenticated',p.fn);
   execute format('grant execute on function %s to service_role',p.fn);
  end if;
 end loop;
end $$;
