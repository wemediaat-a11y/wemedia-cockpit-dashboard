-- Bremse für Login-Links und Einladungen (Edge Function login-link). Kein Zugriff über die API, nur Service-Rolle.
create table if not exists public.login_mails (id bigint generated always as identity primary key, email text not null, art text not null default 'login', am timestamptz not null default now());
create index if not exists login_mails_am on public.login_mails (am);
alter table public.login_mails enable row level security;
revoke all on public.login_mails from anon, authenticated;
