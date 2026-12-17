create table public.vh_aftermove_settings (
 singleton boolean primary key default true check(singleton),
 threshold int not null default 15 check(threshold between 1 and 100000),
 mission_stars int not null default 3 check(mission_stars between 1 and 1000),
 contribution_stars int not null default 3 check(contribution_stars between 1 and 1000),
 referral_stars int not null default 2 check(referral_stars between 1 and 1000),
 milestone_target int not null default 3 check(milestone_target between 1 and 1000),
 milestone_stars int not null default 3 check(milestone_stars between 1 and 1000),
 streak_target int not null default 2 check(streak_target between 2 and 365),
 streak_stars int not null default 2 check(streak_stars between 1 and 1000),
 teasers jsonb not null default '[{"at":5,"text":"There’s a disco ball somewhere in the packing boxes."},{"at":10,"text":"The B-side is almost ready."}]',
 reward text not null default 'Golden admission ticket',
 capacity int not null default 0 check(capacity between 0 and 100000),
 budget_inr int check(budget_inr between 0 and 100000000),
 venue text, starts_at timestamptz, published_at timestamptz
);
insert into public.vh_aftermove_settings default values;

create table public.vh_aftermove_super_admins (
 user_id uuid primary key references public.vh_admins(user_id) on delete cascade
);

create table public.vh_aftermove_stars (
 volunteer_id uuid not null references public.vh_volunteers(id),
 source text not null check(source in ('mission','contribution','referral','milestone','streak')),
 event_key text not null,
 stars int not null check(stars between 1 and 1000),
 contribution_date date,
 mission_id text references public.vh_missions(id),
 label text not null,
 verified_by uuid,
 created_at timestamptz not null default now(),
 primary key(volunteer_id,event_key)
);

create table public.vh_aftermove_referrals (
 referred_id uuid primary key references public.vh_volunteers(id),
 referrer_id uuid not null references public.vh_volunteers(id),
 verified_at timestamptz, verified_by uuid,
 created_at timestamptz not null default now(),
 check(referred_id<>referrer_id)
);
create index vh_aftermove_referrals_referrer_idx on public.vh_aftermove_referrals(referrer_id);

create table public.vh_aftermove_tickets (
 id uuid primary key default gen_random_uuid(),
 volunteer_id uuid not null unique references public.vh_volunteers(id),
 number bigint generated always as identity unique,
 reward text not null,
 issued_via text not null check(issued_via in ('stars','manual')),
 issued_by uuid, issued_at timestamptz not null default now(),
 opened_at timestamptz,
 rsvp text not null default 'pending' check(rsvp in ('pending','going','declined')),
 admitted_at timestamptz, admitted_by uuid
);

alter table public.vh_aftermove_settings enable row level security;
alter table public.vh_aftermove_super_admins enable row level security;
alter table public.vh_aftermove_stars enable row level security;
alter table public.vh_aftermove_referrals enable row level security;
alter table public.vh_aftermove_tickets enable row level security;

create function public.aftermove_move_done() returns boolean
language sql stable set search_path=public as $$
 select coalesce(bool_and(m.completed),false) from vh_missions m join vh_locations l on l.id=m.location_id where l.active;
$$;

create function public.aftermove_best_streak(p_member uuid) returns int
language sql stable set search_path=public as $$
 select coalesce(max(length),0)::int from (
  select count(*) length from (
   select day-(row_number() over(order by day))::int as island from (
    select distinct contribution_date as day from vh_aftermove_stars
     where volunteer_id=p_member and contribution_date is not null
   ) days
  ) groups group by island
 ) streaks;
$$;

create function public.aftermove_refresh(p_member uuid) returns void
language plpgsql set search_path=public as $$
declare cfg vh_aftermove_settings; missions int; streak int;
begin
 perform pg_advisory_xact_lock(982022);
 if not exists(select 1 from vh_volunteers where id=p_member and active and not deleted) then return; end if;
 select * into cfg from vh_aftermove_settings;
 select count(distinct mission_id) into missions from vh_aftermove_stars where volunteer_id=p_member and source='mission';
 streak:=aftermove_best_streak(p_member);
 if missions>=cfg.milestone_target then
  insert into vh_aftermove_stars(volunteer_id,source,event_key,stars,label)
   values(p_member,'milestone','milestone:'||cfg.milestone_target,cfg.milestone_stars,cfg.milestone_target||' different missions completed')
   on conflict do nothing;
 end if;
 if streak>=cfg.streak_target then
  insert into vh_aftermove_stars(volunteer_id,source,event_key,stars,label)
   values(p_member,'streak','streak:'||cfg.streak_target,cfg.streak_stars,cfg.streak_target||' days pitching in')
   on conflict do nothing;
 end if;
 if (select coalesce(sum(stars),0) from vh_aftermove_stars where volunteer_id=p_member)>=cfg.threshold then
  insert into vh_aftermove_tickets(volunteer_id,issued_via,reward)
   values(p_member,'stars',cfg.reward) on conflict(volunteer_id) do nothing;
 end if;
end;
$$;

create function public.aftermove_credit_booking(p_booking uuid) returns void
language plpgsql set search_path=public as $$
begin
 perform pg_advisory_xact_lock(982022);
 insert into vh_aftermove_stars(volunteer_id,source,event_key,stars,contribution_date,mission_id,label)
 select b.volunteer_id,'mission','booking:'||b.id,c.mission_stars,
  (coalesce(b.start_at,now()) at time zone 'Asia/Kolkata')::date,b.mission_id,m.name
 from vh_bookings b join vh_missions m on m.id=b.mission_id join vh_volunteers v on v.id=b.volunteer_id
 cross join vh_aftermove_settings c
 where b.id=p_booking and b.status='completed' and v.active and not v.deleted
 on conflict do nothing;
 if found then perform aftermove_refresh((select volunteer_id from vh_bookings where id=p_booking)); end if;
end;
$$;

create function public.aftermove_booking_done() returns trigger
language plpgsql set search_path=public as $$
begin
 if new.status='completed' then
  perform aftermove_credit_booking(new.id);
 end if;
 return new;
end;
$$;
create trigger vh_aftermove_bookings_completed after insert or update of status on public.vh_bookings
 for each row execute function public.aftermove_booking_done();
select public.aftermove_credit_booking(id) from public.vh_bookings where status='completed';

-- Register a referral atomically with a first booking. Booking validation stays in village_reserve.
create function public.village_reserve_with_referral(p_hash text,p_request uuid,p_fingerprint text,p_body jsonb,
 p_returning boolean,p_whatsapp boolean,p_referral text) returns jsonb language plpgsql set search_path=public as $$
declare crew jsonb; repeat_request boolean; member uuid;
begin
 perform pg_advisory_xact_lock(982021);
 repeat_request:=exists(select 1 from vh_booking_requests where request_id=p_request);
 crew:=village_reserve(p_hash,p_request,p_fingerprint,p_body,p_returning,p_whatsapp);
 if crew is null or repeat_request or p_returning then return crew; end if;
 member:=(crew->>'id')::uuid;
 insert into vh_aftermove_referrals(referred_id,referrer_id)
 select member,v.id from vh_volunteers v join vh_volunteers joined on joined.id=member
 where 'VLG-'||lpad(v.number::text,greatest(4,length(v.number::text)),'0')=upper(p_referral)
 and v.id<>member and v.active and not v.deleted and v.phone is not null and v.phone<>joined.phone
 on conflict do nothing;
 return crew;
end;
$$;

create function public.village_aftermove_passport(p_hash text) returns jsonb
language plpgsql set search_path=public as $$
declare v vh_volunteers; cfg vh_aftermove_settings; t vh_aftermove_tickets; score int; announced boolean; available jsonb;
begin
 select * into v from vh_volunteers where token_hash=p_hash and active and not deleted;
 if not found then return null; end if;
 select * into cfg from vh_aftermove_settings;
 select * into t from vh_aftermove_tickets where volunteer_id=v.id;
 select coalesce(sum(s.stars),0) into score from vh_aftermove_stars s where s.volunteer_id=v.id;
 announced:=cfg.published_at is not null and aftermove_move_done();
 if t.id is null then
  select village_catalogue()->'slots' into available;
 end if;
 return jsonb_build_object(
  'stars',score,'threshold',cfg.threshold,'remaining',greatest(0,cfg.threshold-score),
  'referralCode','VLG-'||lpad(v.number::text,greatest(4,length(v.number::text)),'0'),
  'verifiedReferrals',(select count(*) from vh_aftermove_referrals where referrer_id=v.id and verified_at is not null),
  'bestStreak',aftermove_best_streak(v.id),'streakTarget',cfg.streak_target,'streakStars',cfg.streak_stars,
  'missions',(select count(distinct mission_id) from vh_aftermove_stars where volunteer_id=v.id and source='mission'),
  'missionTarget',cfg.milestone_target,'milestoneStars',cfg.milestone_stars,'missionStars',cfg.mission_stars,
  'remoteStars',cfg.contribution_stars,'referralStars',cfg.referral_stars,
  'teasers',coalesce((select jsonb_agg(jsonb_build_object('at',(item->>'at')::int,'text',case when score>=(item->>'at')::int then item->>'text' end)
   order by (item->>'at')::int) from jsonb_array_elements(cfg.teasers) item),'[]'),
  'suggestions',case when t.id is not null then '[]'::jsonb else coalesce((
   select jsonb_agg(to_jsonb(suggestion)) from (
    select m.id,m.designation,l.name as location,l.remote from vh_missions m join vh_locations l on l.id=m.location_id
    where l.active and not m.completed and (l.remote or exists(
     select 1 from jsonb_array_elements(coalesce(available->m.id,'[]')) slot where slot->>'state' in ('available','urgent','limited')
    )) and not exists(select 1 from vh_bookings b where b.volunteer_id=v.id and b.mission_id=m.id
     and (b.status in ('confirmed','checked_in','checked_out') or (l.remote and b.start_at is null and b.status<>'cancelled')))
    order by m.urgent desc,l.remote desc,m.id limit 3
   ) suggestion),'[]') end,
  'ticket',case when t.id is not null then jsonb_build_object('id',t.id,
   'number','AF-'||lpad(t.number::text,greatest(4,length(t.number::text)),'0'),'name',v.name,
   'crew','VLG-'||lpad(v.number::text,greatest(4,length(v.number::text)),'0'),
   'reward',t.reward,'rsvp',t.rsvp,'opened',t.opened_at is not null,'used',t.admitted_at is not null) end,
  'event',case when announced and t.id is not null then jsonb_build_object(
   'venue',cfg.venue,'startsAt',cfg.starts_at,'full',t.rsvp<>'going' and
   (select count(*) from vh_aftermove_tickets x join vh_volunteers y on y.id=x.volunteer_id where x.rsvp='going' and y.active and not y.deleted)>=cfg.capacity) end
 );
end;
$$;

create function public.aftermove_set_rsvp(p_ticket uuid,p_rsvp text) returns void
language plpgsql set search_path=public as $$
declare cfg vh_aftermove_settings; t vh_aftermove_tickets;
begin
 perform pg_advisory_xact_lock(982022);
 select * into cfg from vh_aftermove_settings;
 select * into t from vh_aftermove_tickets where id=p_ticket
  and exists(select 1 from vh_volunteers v where v.id=volunteer_id and v.active and not v.deleted);
 if not found then raise exception 'This invitation is unavailable.'; end if;
 if p_rsvp not in ('pending','going','declined') then raise exception 'Choose a valid RSVP.'; end if;
 if t.rsvp=p_rsvp then return; end if;
 if t.admitted_at is not null then raise exception 'This ticket has already been checked in.'; end if;
 if p_rsvp='going' then
  if cfg.published_at is null or not aftermove_move_done() then raise exception 'RSVPs open when Bhuvi announces the party.'; end if;
  if (select count(*) from vh_aftermove_tickets x join vh_volunteers v on v.id=x.volunteer_id where x.rsvp='going' and v.active and not v.deleted)>=cfg.capacity then
   raise exception 'The guest list is full right now.';
  end if;
 end if;
 update vh_aftermove_tickets set rsvp=p_rsvp where id=p_ticket;
end;
$$;

create function public.village_aftermove_participant(p_hash text,p_action text,p_value text default null) returns jsonb
language plpgsql set search_path=public as $$
declare member uuid; ticket_id uuid;
begin
 select id into member from vh_volunteers where token_hash=p_hash and active and not deleted;
 if not found then raise exception 'This Village Passport link is unavailable.'; end if;
 perform aftermove_refresh(member);
 select id into ticket_id from vh_aftermove_tickets where volunteer_id=member;
 if p_action='rsvp' then
  if ticket_id is null then raise exception 'Unlock your golden ticket first.'; end if;
  if p_value not in ('going','declined') then raise exception 'Choose a valid RSVP.'; end if;
  perform aftermove_set_rsvp(ticket_id,p_value);
 elsif p_action='open' then
  if ticket_id is null then raise exception 'Your golden ticket is still locked.'; end if;
  update vh_aftermove_tickets set opened_at=now() where id=ticket_id and opened_at is null;
 else raise exception 'Unknown Passport action.'; end if;
 return village_aftermove_passport(p_hash);
end;
$$;

create function public.aftermove_can_configure(p_admin uuid) returns boolean
language sql stable set search_path=public as $$
 select exists(select 1 from vh_aftermove_super_admins where user_id=p_admin);
$$;

create function public.village_aftermove_admin(p_admin uuid,p_action text,p_body jsonb default '{}'::jsonb)
returns jsonb language plpgsql set search_path=public as $$
declare cfg vh_aftermove_settings; member uuid; inviter uuid; ticket_row vh_aftermove_tickets; venue_value text; start_value timestamptz; capacity_value int;
 owner_access boolean; move_complete boolean; announced boolean;
begin
 if not exists(select 1 from vh_admins where user_id=p_admin) then raise exception 'Moving HQ admin access is required.'; end if;
 owner_access:=aftermove_can_configure(p_admin);
 if p_action in ('invite','settings','publish','unpublish') and not owner_access then
  raise exception 'Aftermove super-admin access is required.';
 end if;
 if p_action<>'read' then perform pg_advisory_xact_lock(982022); end if;
 select * into cfg from vh_aftermove_settings;
 if p_action='settings' then
  venue_value:=nullif(trim(p_body->>'venue'),'');
  start_value:=(p_body->>'startsAt')::timestamptz;
  capacity_value:=(p_body->>'capacity')::int;
  if capacity_value<(select count(*) from vh_aftermove_tickets x join vh_volunteers v on v.id=x.volunteer_id where x.rsvp='going' and v.active and not v.deleted) then
   raise exception 'Capacity cannot be lower than the confirmed guest count.';
  end if;
  update vh_aftermove_settings set threshold=(p_body->>'threshold')::int,mission_stars=(p_body->>'missionStars')::int,
   contribution_stars=(p_body->>'contributionStars')::int,referral_stars=(p_body->>'referralStars')::int,
   milestone_target=(p_body->>'milestoneTarget')::int,milestone_stars=(p_body->>'milestoneStars')::int,
   streak_target=(p_body->>'streakTarget')::int,streak_stars=(p_body->>'streakStars')::int,
   teasers=p_body->'teasers',reward=p_body->>'reward',capacity=capacity_value,
   budget_inr=(p_body->>'budget')::int,venue=venue_value,starts_at=start_value,
   published_at=case when venue is distinct from venue_value or starts_at is distinct from start_value then null else published_at end;
  perform aftermove_refresh(id) from vh_volunteers where active and not deleted;
 elsif p_action='publish' then
  if not aftermove_move_done() then raise exception 'Mark every active moving mission complete before publishing.'; end if;
  if cfg.venue is null or cfg.starts_at is null or cfg.capacity<1 then raise exception 'Set a venue, date and guest capacity before publishing.'; end if;
  if cfg.starts_at<=now() then raise exception 'Choose a future party date and time before publishing.'; end if;
  update vh_aftermove_settings set published_at=coalesce(published_at,now());
 elsif p_action='unpublish' then
  update vh_aftermove_settings set published_at=null;
 elsif p_action in ('invite','contribution','verify_referral') then
  member:=(p_body->>'member')::uuid;
  if not exists(select 1 from vh_volunteers where id=member and active and not deleted) then raise exception 'That crew member is unavailable.'; end if;
  if p_action='invite' then
   insert into vh_aftermove_tickets(volunteer_id,issued_via,issued_by,reward) values(member,'manual',p_admin,cfg.reward) on conflict(volunteer_id) do nothing;
  elsif p_action='contribution' then
   if (p_body->>'date')::date>(now() at time zone 'Asia/Kolkata')::date then raise exception 'Verify contributions after they happen.'; end if;
   insert into vh_aftermove_stars(volunteer_id,source,event_key,stars,contribution_date,label,verified_by)
   values(member,'contribution','contribution:'||(p_body->>'request'),cfg.contribution_stars,(p_body->>'date')::date,p_body->>'label',p_admin)
   on conflict do nothing;
   perform aftermove_refresh(member);
  else
   select r.referrer_id into inviter from vh_aftermove_referrals r
    join vh_volunteers a on a.id=r.referrer_id join vh_volunteers b on b.id=r.referred_id
    where r.referred_id=member and a.active and not a.deleted and a.phone<>b.phone;
   if inviter is null then raise exception 'There is no eligible referral to verify.'; end if;
   if not exists(select 1 from vh_aftermove_stars where volunteer_id=member and source in ('mission','contribution')) then
    raise exception 'Verify a contribution from the referred crew member first.';
   end if;
   update vh_aftermove_referrals set verified_at=now(),verified_by=p_admin where referred_id=member and verified_at is null;
   if found then
    insert into vh_aftermove_stars(volunteer_id,source,event_key,stars,label,verified_by)
     values(inviter,'referral','referral:'||member,cfg.referral_stars,'Verified referral',p_admin) on conflict do nothing;
    perform aftermove_refresh(inviter);
   end if;
  end if;
 elsif p_action in ('rsvp','admit') then
  select x.* into ticket_row from vh_aftermove_tickets x join vh_volunteers v on v.id=x.volunteer_id
   where x.id=(p_body->>'ticket')::uuid and v.active and not v.deleted;
  if not found then raise exception 'This invitation is unavailable.'; end if;
  if p_action='rsvp' then perform aftermove_set_rsvp(ticket_row.id,p_body->>'value');
  else
   if cfg.published_at is null or not aftermove_move_done() then raise exception 'Entry opens after the party is announced.'; end if;
   if ticket_row.rsvp<>'going' then raise exception 'This guest has no confirmed RSVP.'; end if;
   if ticket_row.admitted_at is not null then raise exception 'This golden ticket has already been used.'; end if;
   update vh_aftermove_tickets set admitted_at=now(),admitted_by=p_admin where id=ticket_row.id;
  end if;
 elsif p_action<>'read' then raise exception 'Unknown Moving HQ action.';
 end if;
 select * into cfg from vh_aftermove_settings;
 move_complete:=aftermove_move_done();
 announced:=cfg.published_at is not null and move_complete;
 if not owner_access then
  cfg.budget_inr:=null;
  if not announced then cfg.venue:=null; cfg.starts_at:=null; cfg.published_at:=null; end if;
 end if;
 return jsonb_build_object('settings',to_jsonb(cfg)-'singleton','canConfigure',owner_access,
  'superAdminConfigured',exists(select 1 from vh_aftermove_super_admins),
  'moveComplete',move_complete,'announced',announced,
  'members',coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'name',v.name,'phone',v.phone,
   'crew','VLG-'||lpad(v.number::text,greatest(4,length(v.number::text)),'0'),'stars',coalesce(points.total,0),
   'eligible',coalesce(points.total,0)>=cfg.threshold,'verifiedContribution',coalesce(points.contributed,false),
   'referredBy',referrer.name,'referralVerified',r.verified_at is not null,
   'ticket',case when t.id is not null then jsonb_build_object('id',t.id,
   'number','AF-'||lpad(t.number::text,greatest(4,length(t.number::text)),'0'),
   'rsvp',t.rsvp,'via',t.issued_via,'admittedAt',t.admitted_at) end)
   order by v.name,v.number)
   from vh_volunteers v left join vh_aftermove_tickets t on t.volunteer_id=v.id
   left join vh_aftermove_referrals r on r.referred_id=v.id
   left join vh_volunteers referrer on referrer.id=r.referrer_id and referrer.active and not referrer.deleted
   left join lateral (select sum(s.stars) total,bool_or(s.source in ('mission','contribution')) contributed from vh_aftermove_stars s where s.volunteer_id=v.id) points on true
   where v.active and not v.deleted),'[]'));
end;
$$;

do $$ declare f record; begin
 for f in select oid::regprocedure as fn from pg_proc
 where pronamespace='public'::regnamespace and (proname like 'aftermove_%' or proname like 'village_aftermove_%' or proname='village_reserve_with_referral') loop
  execute format('revoke all on function %s from public',f.fn);
  if exists(select 1 from pg_roles where rolname='anon') then
   execute format('revoke all on function %s from anon,authenticated',f.fn);
   execute format('grant execute on function %s to service_role',f.fn);
  end if;
 end loop;
 if exists(select 1 from pg_roles where rolname='service_role') then
  revoke all on public.vh_aftermove_settings,public.vh_aftermove_super_admins,public.vh_aftermove_stars,
   public.vh_aftermove_referrals,public.vh_aftermove_tickets from anon,authenticated;
  grant select,insert,update on public.vh_aftermove_settings,public.vh_aftermove_referrals,public.vh_aftermove_tickets to service_role;
  grant select on public.vh_aftermove_super_admins to service_role;
  revoke update,delete,truncate on public.vh_aftermove_stars from service_role;
  grant select,insert on public.vh_aftermove_stars to service_role;
  grant usage,select on sequence public.vh_aftermove_tickets_number_seq to service_role;
 end if;
end $$;
notify pgrst, 'reload schema';
