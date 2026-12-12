create function village_whatsapp_allowed(p_id uuid,p_template text default 'booking') returns boolean language sql set search_path=public as $$
 select exists(select 1 from bookings b join volunteers v on v.id=b.volunteer_id
 join notification_consents n on n.volunteer_id=v.id join whatsapp_messages w on w.booking_id=b.id
 where b.id=p_id and w.template=p_template and v.active and not v.deleted and n.enabled and w.status='queued'
 and case p_template when 'cancelled' then b.status='cancelled'
   when 'thanks' then b.status in ('checked_out','completed')
   when 'instructions' then b.status in ('confirmed','checked_in')
   when 'reminder' then b.status='confirmed' and b.start_at>now()
   else b.status='confirmed' end);
$$;
create function village_whatsapp_accept(p_id uuid,p_provider text,p_template text default 'booking') returns void language plpgsql set search_path=public as $$
declare state_value text;
begin
 perform pg_advisory_xact_lock(hashtext(p_provider)::bigint);
 select status into state_value from whatsapp_webhook_events where provider_id=p_provider
 order by case status when 'read' then 4 when 'delivered' then 3 when 'failed' then 2 else 1 end desc limit 1;
 update whatsapp_messages set provider_id=p_provider,status=coalesce(state_value,'accepted'),updated_at=now()
  where booking_id=p_id and template=p_template and provider_id is null;
 perform village_queue('sheets','register');
end $$;
create or replace function village_webhook(p_key text,p_provider text,p_status text) returns void language plpgsql set search_path=public as $$
declare changed int;
begin
 perform pg_advisory_xact_lock(hashtext(p_provider)::bigint);
 insert into whatsapp_webhook_events(event_key,provider_id,status) values(p_key,p_provider,p_status) on conflict do nothing;
 if not found then return; end if;
 update whatsapp_messages set status=p_status,updated_at=now() where provider_id=p_provider and
 case p_status when 'failed' then status in ('accepted','queued','sent') when 'sent' then status in ('accepted','queued')
 when 'delivered' then status in ('accepted','queued','sent','failed') when 'read' then status<>'read' else false end;
 get diagnostics changed=row_count;
 if changed>0 then perform village_queue('sheets','register'); end if;
end $$;
revoke all on function village_whatsapp_allowed(uuid,text),village_whatsapp_accept(uuid,text,text) from public;
do $$ begin if exists(select 1 from pg_roles where rolname='anon') then
 revoke all on function village_whatsapp_allowed(uuid,text),village_whatsapp_accept(uuid,text,text) from anon,authenticated;
 grant execute on function village_whatsapp_allowed(uuid,text),village_whatsapp_accept(uuid,text,text) to service_role;
end if; end $$;
