-- A portrait can arrive after the ID card has gone out, for example when the upload failed and was retried.
-- The first one sends the card again, once, this time with the portrait on it.
alter table public.vh_whatsapp_messages add column photo_sent boolean not null default false;

create function public.village_send_photo_card(p_volunteer uuid) returns void language plpgsql set search_path=public as $$
declare card uuid;
begin
 update vh_whatsapp_messages w set status='queued',provider_id=null,photo_sent=true,updated_at=now() from vh_bookings b
  where b.id=w.booking_id and b.volunteer_id=p_volunteer and b.status='confirmed' and w.template='booking' and w.id_card and not w.photo_sent
  and w.status in ('accepted','sent','delivered','read','failed') returning w.booking_id into card;
 if card is not null then perform village_queue('whatsapp',card::text); end if;
end $$;

create or replace function public.village_photo_commit(p_id uuid,p_path text,p_share boolean) returns boolean language plpgsql set search_path=public as $$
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
 if previous is null then perform village_send_photo_card(p_id); end if;
 for previous in delete from vh_crew_cards where volunteer_id=p_id returning path loop
  perform village_queue('storage',previous);
 end loop;
 perform village_queue('sheets','register');
 return true;
end $$;

-- A portrait saved while its card was already being sent missed that card. Claiming a job sets its lease to five minutes ahead.
create function public.village_photo_missed() returns trigger language plpgsql set search_path=public as $$
declare person uuid;
begin
 select b.volunteer_id into person from vh_bookings b
  join vh_volunteer_photos p on p.volunteer_id=b.volunteer_id
  join vh_integration_outbox o on o.kind='whatsapp' and o.subject=b.id::text and o.state='running'
  where b.id=new.booking_id and p.created_at>o.lease_until-interval '5 minutes';
 if person is not null then perform village_send_photo_card(person); end if;
 return null;
end $$;
create trigger vh_photo_missed after update of status on public.vh_whatsapp_messages for each row
 when (old.status='queued' and new.status in ('accepted','sent','delivered','read') and new.id_card and not new.photo_sent)
 execute function public.village_photo_missed();

revoke all on function public.village_send_photo_card(uuid),public.village_photo_missed() from public;
do $$ begin
 if exists(select 1 from pg_roles where rolname='anon') then
  revoke all on function public.village_send_photo_card(uuid),public.village_photo_missed() from anon,authenticated;
  grant execute on function public.village_send_photo_card(uuid),public.village_photo_missed() to service_role;
 end if;
end $$;
notify pgrst, 'reload schema';
