-- Verschickte Angebote: Nummer aus sevDesk, Empfänger und PDF. Eine Zeile je Fassung eines Angebots (deal_id + fassung).
-- Geschrieben wird nur von der Funktion „angebot“; lesen dürfen Admin und Setter/Closer (Honorare sind vertraulich).
create table if not exists public.angebote (
  id uuid primary key default gen_random_uuid(),
  deal_id text not null,
  fassung text not null,
  firma text not null default '',
  status text not null default 'laeuft' check (status in ('laeuft', 'fehler', 'angelegt', 'verschickt')),
  nummer text,
  sevdesk_id text,
  netto numeric(12, 2) not null default 0,
  empfaenger text,
  verschickt_am timestamptz,
  verschickt_von text,
  sevdesk_ok boolean not null default false,
  pdf text,
  erstellt_von uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (deal_id, fassung)
);
create unique index if not exists angebote_nummer on public.angebote (nummer) where nummer is not null;
alter table public.angebote enable row level security;
revoke all on public.angebote from anon, authenticated;
grant select on public.angebote to authenticated;
create policy ang_sel on public.angebote for select to authenticated using ((select public.darf_crm()));
