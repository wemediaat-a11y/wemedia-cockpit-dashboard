-- WEMEDIA Cockpit · Kunden-Fenster (WEUPGRADE)
-- Kunden-Websites (z. B. car-rep.at) zeigen die Freigaben direkt im eigenen Dashboard an.
-- Jede Website bekommt einen eigenen Schlüssel; gespeichert wird nur der SHA-256-Hash.
-- Zugriff nur über die Edge Function „kunden-portal“ (Service-Rolle) – keine Policies für anon/authenticated.

create table if not exists portal_keys (
  key_hash   text primary key,
  client_id  bigint not null references clients(id) on delete cascade,
  label      text not null default '',
  created_at timestamptz not null default now(),
  last_used  timestamptz
);
alter table portal_keys enable row level security;
revoke all on portal_keys from anon, authenticated;
