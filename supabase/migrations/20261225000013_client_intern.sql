-- Internes zum Kunden (Kontakte, Gut zu wissen, Meetings): nur fürs Team, Kunden mit Portal-Login sehen das nie
create table public.client_intern (
  client_id bigint primary key references public.clients(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.client_intern enable row level security;
create policy ci_sel on public.client_intern for select to authenticated using (is_team());
create policy ci_ins on public.client_intern for insert to authenticated with check (is_team());
create policy ci_upd on public.client_intern for update to authenticated using (is_team()) with check (is_team());
revoke all on public.client_intern from anon;
