-- Echte Zahlen aus Meta (Werbekonten, Facebook-Seiten, Instagram) · Edge Function „meta-daten“ schreibt, das Team liest
create table public.meta_konten (
  id         text primary key,                       -- act_… oder Seiten-ID
  art        text not null check (art in ('werbekonto','seite')),
  name       text not null default '',
  client_id  bigint references public.clients(id) on delete set null,
  data       jsonb not null default '{}'::jsonb,     -- Seite: Follower, Instagram-Profil, letzte Beiträge
  fehler     text,
  stand      timestamptz
);
create index meta_konten_client on public.meta_konten(client_id);
create table public.meta_kampagnen (
  id text primary key,
  konto_id text not null references public.meta_konten(id) on delete cascade,
  name text not null default '', status text not null default '', ziel text not null default '',
  updated_at timestamptz not null default now()
);
create index meta_kampagnen_konto on public.meta_kampagnen(konto_id);
create table public.meta_tage (
  konto_id text not null references public.meta_konten(id) on delete cascade,
  kampagne_id text not null, tag date not null,
  ausgaben numeric not null default 0, impressionen bigint not null default 0, klicks bigint not null default 0,
  ergebnisse numeric not null default 0, ergebnis_art text not null default '',
  primary key (konto_id, kampagne_id, tag)
);
create index meta_tage_tag on public.meta_tage(tag);
alter table public.meta_konten enable row level security;
alter table public.meta_kampagnen enable row level security;
alter table public.meta_tage enable row level security;
create policy mk_sel on public.meta_konten for select to authenticated using (is_team());
create policy mk_upd on public.meta_konten for update to authenticated using (my_role() = 'admin') with check (my_role() = 'admin');
create policy mka_sel on public.meta_kampagnen for select to authenticated using (is_team());
create policy mt_sel on public.meta_tage for select to authenticated using (is_team());
revoke all on public.meta_konten, public.meta_kampagnen, public.meta_tage from anon;
-- Summen pro Kampagne für einen Zeitraum (RLS gilt weiter)
create view public.meta_summen_tage with (security_invoker = true) as
  select k.client_id, t.konto_id, t.kampagne_id, t.tag, c.name, c.status, c.ziel, t.ausgaben, t.impressionen, t.klicks, t.ergebnisse, t.ergebnis_art
  from public.meta_tage t join public.meta_konten k on k.id = t.konto_id left join public.meta_kampagnen c on c.id = t.kampagne_id;
create function public.meta_summen(tage int, kunde bigint default null)
returns table(client_id bigint, konto_id text, kampagne_id text, name text, status text, ausgaben numeric, impressionen bigint, klicks bigint, ergebnisse numeric, ergebnis_art text)
language sql stable security invoker set search_path = '' as $$
  select s.client_id, s.konto_id, s.kampagne_id, max(s.name), max(s.status), sum(s.ausgaben), sum(s.impressionen)::bigint, sum(s.klicks)::bigint, sum(s.ergebnisse), max(s.ergebnis_art)
  from public.meta_summen_tage s
  where s.tag > (now() at time zone 'Europe/Vienna')::date - tage and (kunde is null or s.client_id = kunde)
  group by 1, 2, 3
$$;
revoke all on public.meta_summen_tage from anon;
revoke execute on function public.meta_summen(int, bigint) from public, anon;
grant execute on function public.meta_summen(int, bigint) to authenticated;
insert into public.agent_tickets(token, purpose, expires_at)
  values (replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 'meta-daten', '2099-01-01');
select cron.schedule('meta-daten', '20 4,10,14 * * *', $$
  select net.http_post(
    url := 'https://cviwmdvgafkvsdwjmcuv.supabase.co/functions/v1/meta-daten',
    headers := '{"Content-Type":"application/json"}'::jsonb,
    body := jsonb_build_object('ticket', (select token from public.agent_tickets where purpose = 'meta-daten' limit 1)),
    timeout_milliseconds := 150000)
$$);
