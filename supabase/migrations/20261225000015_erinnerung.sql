-- E-Mail-Erinnerung an den Tagesreport (Mo–Fr 16:30 Wien) · Edge Function „erinnerung“
create extension if not exists pg_cron;
create extension if not exists pg_net;
-- echte E-Mail-Adressen fürs Benachrichtigen (die Login-Adresse in profiles bleibt unberührt)
create table public.team_mail (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  mail       text not null check (mail ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'),
  aktiv      boolean not null default true
);
create table public.mail_log (
  profile_id uuid not null references public.profiles(id) on delete cascade,
  art        text not null,
  tag        date not null,
  am         timestamptz not null default now(),
  primary key (profile_id, art, tag)
);
alter table public.team_mail enable row level security;
alter table public.mail_log enable row level security;
create policy tm_admin on public.team_mail for all to authenticated using (my_role() = 'admin') with check (my_role() = 'admin');
create policy ml_admin on public.mail_log for select to authenticated using (my_role() = 'admin');
revoke all on public.team_mail, public.mail_log from anon;
insert into public.agent_tickets(token, purpose, expires_at)
  values (replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 'erinnerung', '2099-01-01');
select cron.schedule('tagesreport-erinnerung', '30 14,15 * * 1-5', $$
  select net.http_post(
    url := 'https://cviwmdvgafkvsdwjmcuv.supabase.co/functions/v1/erinnerung',
    headers := '{"Content-Type":"application/json"}'::jsonb,
    body := jsonb_build_object('ticket', (select token from public.agent_tickets where purpose = 'erinnerung' limit 1)),
    timeout_milliseconds := 30000)
$$);
