-- Kunden-Dashboards live: Änderungszeit wird bei jeder echten Änderung gesetzt (das Cockpit schreibt sie nicht selbst mit)
create or replace function public.setz_updated_at() returns trigger language plpgsql set search_path = '' as $$
begin
  if to_jsonb(new) - 'updated_at' is distinct from to_jsonb(old) - 'updated_at' then new.updated_at := now(); end if;
  return new;
end $$;
revoke execute on function public.setz_updated_at() from public, anon, authenticated;
create trigger posts_updated before update on public.posts for each row execute function public.setz_updated_at();
create trigger campaigns_updated before update on public.campaigns for each row execute function public.setz_updated_at();

-- Welche Kunden-Dashboards sind verbunden und wann haben sie zuletzt abgerufen? (nur fürs Team, ohne den Schlüssel-Hash)
create or replace function public.portal_stand() returns table(client_id bigint, label text, last_used timestamptz)
language sql stable security definer set search_path = '' as $$
  select k.client_id, max(k.label), max(k.last_used) from public.portal_keys k where public.is_team() group by k.client_id
$$;
revoke execute on function public.portal_stand() from public, anon;
grant execute on function public.portal_stand() to authenticated;

-- Meta-Zahlen tagsüber stündlich statt dreimal am Tag
select cron.alter_job((select jobid from cron.job where jobname = 'meta-daten'), schedule := '20 4-20 * * *');
