-- Verträge: eigener, nicht öffentlicher Speicher. Hochladen dürfen Geschäftsführung, Vertrieb und Social Media,
-- öffnen und löschen nur Geschäftsführung und Vertrieb (in Verträgen stehen Preise). Kunden haben keinen Zugriff.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('vertraege','vertraege',false,20971520,array['application/pdf','image/png','image/jpeg','application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
on conflict (id) do nothing;
create policy vt_ins on storage.objects for insert to authenticated with check (bucket_id='vertraege' and public.is_role('admin','sales','smm'));
create policy vt_sel on storage.objects for select to authenticated using (bucket_id='vertraege' and public.is_role('admin','sales'));
create policy vt_del on storage.objects for delete to authenticated using (bucket_id='vertraege' and public.is_role('admin','sales'));
