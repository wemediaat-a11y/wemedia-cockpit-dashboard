-- Beiträge mit Videos: bis 500 MB pro Datei
update storage.buckets set file_size_limit = 524288000 where id = 'brand-files';

-- Gelöschte Beiträge automatisch sichern (die Dateien im Speicher bleiben liegen)
create or replace function public.post_sichern() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.geloescht_sicherung (kunde_id, kunde, tabelle, zeile)
  values (old.client_id, coalesce((select c.name from public.clients c where c.id = old.client_id), ''), 'posts', to_jsonb(old));
  return old;
end $$;
revoke execute on function public.post_sichern() from public, anon, authenticated;
create trigger posts_sichern before delete on public.posts for each row execute function public.post_sichern();

-- Berichte erst ab einem Datum (clients.data.metaAb): zählt nur Kampagnen, die ab dann gestartet sind. Die älteren Zahlen bleiben gespeichert.
create or replace view public.meta_summen_tage with (security_invoker = true) as
 select k.client_id, t.konto_id, t.kampagne_id, t.tag, c.name, c.status, c.ziel, t.ausgaben, t.impressionen, t.klicks, t.ergebnisse, t.ergebnis_art
   from public.meta_tage t
   join public.meta_konten k on k.id = t.konto_id
   left join public.meta_kampagnen c on c.id = t.kampagne_id
   left join public.clients cl on cl.id = k.client_id
  where coalesce(cl.data->>'metaAb', '') = ''
     or not exists (select 1 from public.meta_tage a where a.konto_id = t.konto_id and a.kampagne_id = t.kampagne_id and a.tag < (cl.data->>'metaAb')::date);
