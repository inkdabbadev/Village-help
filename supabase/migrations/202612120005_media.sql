create function village_photo_commit(p_id uuid,p_path text,p_share boolean) returns boolean language plpgsql set search_path=public as $$
declare previous text;
begin
 perform pg_advisory_xact_lock(982021);
 if not exists(select 1 from volunteers where id=p_id and active and not deleted) then
  perform village_queue('storage',p_path); return false;
 end if;
 select path into previous from volunteer_photos where volunteer_id=p_id;
 if previous is not null and previous<>p_path then perform village_queue('storage',previous); end if;
 insert into volunteer_photos(volunteer_id,path) values(p_id,p_path)
 on conflict(volunteer_id) do update set path=excluded.path,created_at=now();
 update volunteers set share_photo=p_share where id=p_id;
 update integration_outbox set run_at=now() where kind='whatsapp' and state='pending' and attempts=0
  and subject in (select id::text from bookings where volunteer_id=p_id);
 for previous in delete from crew_cards where volunteer_id=p_id returning path loop
  perform village_queue('storage',previous);
 end loop;
 perform village_queue('sheets','register');
 return true;
end $$;

create function village_card_commit(p_id uuid,p_variant text,p_source text,p_path text) returns boolean language plpgsql set search_path=public as $$
declare previous text; source_path text; v volunteers;
begin
 perform pg_advisory_xact_lock(982021);
 select * into v from volunteers where id=p_id;
 if p_variant='pass' or p_variant like 'pass:%' or (p_variant='story' and v.share_photo) then select path into source_path from volunteer_photos where volunteer_id=p_id; end if;
 if v.id is null or v.deleted or (p_variant not in ('pass','story') and not exists(
  select 1 from bookings where volunteer_id=p_id and 'pass:'||id::text=p_variant
 )) or source_path is distinct from p_source then
  perform village_queue('storage',p_path); return false;
 end if;
 select path into previous from crew_cards where volunteer_id=p_id and variant=p_variant;
 if previous is not null and previous<>p_path then perform village_queue('storage',previous); end if;
 insert into crew_cards values(p_id,p_variant,p_path) on conflict(volunteer_id,variant) do update set path=excluded.path;
 if previous is distinct from p_path then perform village_queue('sheets','register'); end if;
 return true;
end $$;

revoke all on function village_photo_commit(uuid,text,boolean),village_card_commit(uuid,text,text,text) from public;
do $$ begin if exists(select 1 from pg_roles where rolname='anon') then
 revoke all on function village_photo_commit(uuid,text,boolean),village_card_commit(uuid,text,text,text) from anon,authenticated;
 grant execute on function village_photo_commit(uuid,text,boolean),village_card_commit(uuid,text,text,text) to service_role;
end if; end $$;
