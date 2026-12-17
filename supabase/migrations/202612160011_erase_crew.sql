-- Permanently delete one crew member and everything that belongs to them.
-- Security definer: the star ledger is append-only for service_role, so only this reviewed path may clear it.
create function public.village_erase_crew(p_user uuid,p_id uuid) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare crew_number bigint; own uuid[]; files text[]; path_value text; event record;
begin
 perform pg_advisory_xact_lock(982021);
 perform pg_advisory_xact_lock(982022);
 if not exists(select 1 from vh_admins where user_id=p_user) then raise exception 'Moving HQ admin access is required.'; end if;
 select number into crew_number from vh_volunteers where id=p_id for update;
 if not found then raise exception 'This crew member has already been deleted.'; end if;

 own:=array(select id from vh_bookings where volunteer_id=p_id);
 files:=array(select path from vh_volunteer_photos where volunteer_id=p_id union select path from vh_crew_cards where volunteer_id=p_id);
 -- The app removes these straight away. The queue is the safety net if storage is unreachable.
 foreach path_value in array files loop perform village_queue('storage',path_value); end loop;
 -- The booking row disappears, so the job itself carries what Google Calendar needs.
 for event in select calendar_id,event_id from vh_calendar_sync where booking_id=any(own) loop
  perform village_queue('calendar','erase|'||event.calendar_id||'|'||event.event_id);
 end loop;

 delete from vh_integration_outbox where kind in ('calendar','whatsapp') and split_part(subject,':',1)=any(own::text[]);
 delete from vh_whatsapp_webhook_events where provider_id in (select provider_id from vh_whatsapp_messages where booking_id=any(own));
 delete from vh_whatsapp_messages where booking_id=any(own);
 delete from vh_calendar_sync where booking_id=any(own);
 delete from vh_attendance_records where booking_id=any(own);
 delete from vh_booking_missions where booking_id=any(own);
 delete from vh_bookings where volunteer_id=p_id;
 delete from vh_booking_requests where volunteer_id=p_id;
 delete from vh_aftermove_tickets where volunteer_id=p_id;
 delete from vh_aftermove_stars where volunteer_id=p_id;
 delete from vh_aftermove_referrals where p_id in (referred_id,referrer_id);
 delete from vh_guestbook where volunteer_id=p_id;
 delete from vh_crew_cards where volunteer_id=p_id;
 delete from vh_volunteer_photos where volunteer_id=p_id;
 delete from vh_notification_consents where volunteer_id=p_id;
 delete from vh_volunteers where id=p_id;

 insert into vh_audit_logs(action,actor,target) values('erase',p_user::text,p_id::text);
 perform village_queue('sheets','register');
 return jsonb_build_object('number','VLG-'||lpad(crew_number::text,greatest(4,length(crew_number::text)),'0'),
  'bookings',cardinality(own),'files',to_jsonb(files));
end;
$$;

-- True when this person seems to have joined already: same number, and a matching name.
-- "Asha" and "Asha Menon" on one number match. A different name on a shared family phone does not.
create function public.village_already_joined(p_phone text,p_name text,p_request uuid) returns boolean
language sql stable set search_path=public as $$
 select exists(
  select 1 from vh_volunteers v
  cross join lateral (select lower(regexp_replace(v.name,'[[:space:][:punct:]]+','','g')) saved,
   lower(regexp_replace(p_name,'[[:space:][:punct:]]+','','g')) typed) k
  where v.phone=p_phone and v.active and not v.deleted and k.saved<>'' and k.typed<>''
  and (left(k.saved,length(k.typed))=k.typed or left(k.typed,length(k.saved))=k.saved)
  and not exists(select 1 from vh_booking_requests r where r.volunteer_id=v.id and r.request_id=p_request));
$$;

revoke all on function public.village_erase_crew(uuid,uuid),public.village_already_joined(text,text,uuid) from public;
do $$ begin
 if exists(select 1 from pg_roles where rolname='anon') then
  revoke all on function public.village_erase_crew(uuid,uuid),public.village_already_joined(text,text,uuid) from anon,authenticated;
  grant execute on function public.village_erase_crew(uuid,uuid),public.village_already_joined(text,text,uuid) to service_role;
 end if;
end $$;
notify pgrst, 'reload schema';
