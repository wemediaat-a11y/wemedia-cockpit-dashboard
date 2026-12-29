-- Ausgeführt am 29.12.2026 nach Freigabe durch Camillo.
-- Freigabe-Link für Kunden ohne eigenes Dashboard: erzeugt einen Schlüssel für die Seite /kunde.
-- In portal_keys liegt nur der Hash; der Link selbst steht in client_intern (nur Team), damit man ihn wieder kopieren kann.
create or replace function public.freigabe_link(p_client bigint) returns text
language plpgsql security definer set search_path = '' as $$
declare t text;
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('admin', 'smm')) then raise exception 'Nicht berechtigt'; end if;
  if not exists (select 1 from public.clients c where c.id = p_client) then raise exception 'Kunde nicht gefunden'; end if;
  select i.data ->> 'freigabelink' into t from public.client_intern i where i.client_id = p_client;
  if t is not null and exists (select 1 from public.portal_keys k where k.key_hash = encode(extensions.digest(t, 'sha256'), 'hex')) then return t; end if;
  t := encode(extensions.gen_random_bytes(24), 'hex');
  insert into public.portal_keys (key_hash, client_id, label) values (encode(extensions.digest(t, 'sha256'), 'hex'), p_client, 'Freigabe-Link');
  insert into public.client_intern (client_id, data) values (p_client, jsonb_build_object('freigabelink', t))
    on conflict (client_id) do update set data = public.client_intern.data || jsonb_build_object('freigabelink', t), updated_at = now();
  return t;
end $$;

-- Link sperren: der Hash wird unbrauchbar gemacht, der Eintrag bleibt zum Nachvollziehen stehen
create or replace function public.freigabe_link_sperren(p_client bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('admin', 'smm')) then raise exception 'Nicht berechtigt'; end if;
  update public.portal_keys set key_hash = 'gesperrt-' || key_hash, label = 'Freigabe-Link gesperrt' where client_id = p_client and label = 'Freigabe-Link';
  update public.client_intern set data = data - 'freigabelink', updated_at = now() where client_id = p_client;
end $$;

-- Gesperrte Links zählen nicht als Verbindung
create or replace function public.portal_stand() returns table(client_id bigint, label text, last_used timestamptz)
language sql stable security definer set search_path = '' as $$
  select k.client_id, max(k.label), max(k.last_used) from public.portal_keys k where public.is_team() and k.key_hash not like 'gesperrt-%' group by k.client_id
$$;
revoke execute on function public.freigabe_link(bigint), public.freigabe_link_sperren(bigint), public.portal_stand() from public, anon;
grant execute on function public.freigabe_link(bigint), public.freigabe_link_sperren(bigint), public.portal_stand() to authenticated;
