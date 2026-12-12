create table public.vh_guestbook (
 volunteer_id uuid primary key references public.vh_volunteers(id),
 public_id uuid not null unique default gen_random_uuid(),
 signature text check (signature is null or char_length(signature) between 1 and 40),
 message text not null check (char_length(message) between 2 and 280),
 public_consent boolean not null default false,
 approved boolean not null default false,
 updated_at timestamptz not null default now(),
 check (not approved or public_consent)
);
alter table public.vh_guestbook enable row level security;

create function public.village_story() returns jsonb
language sql stable set search_path=public as $$
 select jsonb_build_object(
  'progress',(select jsonb_build_object('total',count(*),'completed',count(*) filter(where m.completed))
   from vh_missions m join vh_locations l on l.id=m.location_id where l.active),
  'wall',coalesce((select jsonb_agg(jsonb_build_object('key',n.key,'signature',n.signature,'message',n.message) order by n.updated_at desc)
   from (select g.public_id as key,g.signature,g.message,g.updated_at from vh_guestbook g
   join vh_volunteers v on v.id=g.volunteer_id
   where v.active and not v.deleted and g.public_consent and g.approved order by g.updated_at desc limit 24) n),'[]')
 );
$$;

create function public.village_guestbook(p_hash text,p_action text,p_message text default null,p_signature text default null,p_public boolean default false)
returns jsonb language plpgsql set search_path=public as $$
declare member_id uuid; result jsonb;
begin
 select id into member_id from vh_volunteers where token_hash=p_hash and active and not deleted for update;
 if not found then raise exception 'This crew link can no longer open the guestbook.'; end if;
 if p_action='save' then
  insert into vh_guestbook(volunteer_id,signature,message,public_consent)
   values(member_id,nullif(trim(p_signature),''),trim(p_message),p_public)
   on conflict(volunteer_id) do update set signature=excluded.signature,message=excluded.message,
   public_consent=excluded.public_consent,approved=false,updated_at=now();
 elsif p_action='delete' then
  delete from vh_guestbook where volunteer_id=member_id;
 elsif p_action<>'read' then
  raise exception 'Unknown guestbook action.';
 end if;
 select jsonb_build_object('signature',g.signature,'message',g.message,'public',g.public_consent,'approved',g.approved)
  into result from vh_guestbook g where g.volunteer_id=member_id;
 return result;
end;
$$;

create function public.village_guestbook_review(p_admin uuid,p_action text,p_member uuid default null)
returns jsonb language plpgsql set search_path=public as $$
begin
 if not exists(select 1 from vh_admins where user_id=p_admin) then raise exception 'Moving HQ access is required.'; end if;
 if p_action in ('approve','hide') then
  update vh_guestbook g set approved=(p_action='approve')
   from vh_volunteers v where v.id=g.volunteer_id and v.active and not v.deleted
   and g.volunteer_id=p_member and g.public_consent;
  if not found then raise exception 'That note is no longer available for the wall.'; end if;
 elsif p_action<>'read' then raise exception 'Unknown guestbook action.';
 end if;
 return coalesce((select jsonb_agg(to_jsonb(note) order by note.updated_at desc)
  from (select g.volunteer_id as member,g.signature,g.message,g.public_consent as public,g.approved,g.updated_at
   from vh_guestbook g join vh_volunteers v on v.id=g.volunteer_id
   where v.active and not v.deleted order by g.updated_at desc limit 100) note),'[]');
end;
$$;

-- Clear notes when the existing privacy flow erases a volunteer profile.
create function public.village_guestbook_after_erasure() returns trigger
language plpgsql set search_path=public as $$
begin
 delete from vh_guestbook where volunteer_id=new.id;
 return new;
end;
$$;
create trigger vh_guestbook_after_erasure after update of deleted on public.vh_volunteers
 for each row when (new.deleted and not old.deleted) execute function public.village_guestbook_after_erasure();

revoke all on function public.village_story(),public.village_guestbook(text,text,text,text,boolean),
 public.village_guestbook_review(uuid,text,uuid),public.village_guestbook_after_erasure() from public;
do $$ begin
 if exists (select 1 from pg_roles where rolname='anon') then
  revoke all on table public.vh_guestbook from anon,authenticated;
  revoke all on function public.village_story(),public.village_guestbook(text,text,text,text,boolean),
   public.village_guestbook_review(uuid,text,uuid),public.village_guestbook_after_erasure() from anon,authenticated;
  grant select,insert,update,delete on table public.vh_guestbook to service_role;
  grant execute on function public.village_story(),public.village_guestbook(text,text,text,text,boolean),
   public.village_guestbook_review(uuid,text,uuid) to service_role;
 end if;
end $$;
