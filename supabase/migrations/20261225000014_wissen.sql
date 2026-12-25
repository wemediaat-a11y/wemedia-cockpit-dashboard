-- Wissensdatenbank pro Kunde: die KI schlägt vor, das Team bestätigt, alle Agenten lesen nur Bestätigtes
create table public.wissen (
  id         bigint generated always as identity primary key,
  client_id  bigint not null references public.clients(id) on delete cascade,
  art        text not null default 'fakt' check (art in ('regel','entscheidung','fakt','erkenntnis','person')),
  text       text not null check (char_length(text) between 3 and 600),
  quelle     jsonb not null default '{}'::jsonb,
  status     text not null default 'vorschlag' check (status in ('vorschlag','aktiv','abgelehnt','veraltet')),
  ersetzt    bigint references public.wissen(id) on delete set null,
  von        text not null default '',
  geprueft_von text,
  geprueft_am  timestamptz,
  created_at timestamptz not null default now()
);
create index wissen_kunde on public.wissen(client_id, status);
create index wissen_ersetzt on public.wissen(ersetzt) where ersetzt is not null;
-- welche Quelle in welchem Stand schon ausgewertet ist
create table public.wissen_quellen (
  client_id bigint not null references public.clients(id) on delete cascade,
  ref       text not null,
  hash      text not null,
  am        timestamptz not null default now(),
  primary key (client_id, ref)
);
alter table public.wissen enable row level security;
alter table public.wissen_quellen enable row level security;
create policy wi_sel on public.wissen for select to authenticated using (is_team());
create policy wi_ins on public.wissen for insert to authenticated with check (is_team());
create policy wi_upd on public.wissen for update to authenticated using (is_team()) with check (is_team());
create policy wq_sel on public.wissen_quellen for select to authenticated using (is_team());
create policy wq_ins on public.wissen_quellen for insert to authenticated with check (is_team());
create policy wq_upd on public.wissen_quellen for update to authenticated using (is_team()) with check (is_team());
revoke all on public.wissen, public.wissen_quellen from anon;
