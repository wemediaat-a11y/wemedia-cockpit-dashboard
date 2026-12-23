-- Projekte & To-dos: Aufgaben einem Kunden zuteilen
alter table public.pm_tasks add column if not exists client_id bigint references public.clients(id) on delete set null;
create index if not exists pm_tasks_client on public.pm_tasks (client_id);

-- Verlauf: Kundenwechsel mitschreiben
create or replace function pm_task_after() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform pm_log(new.id, 'erstellt', new.title, jsonb_build_object('an', new.assignee, 'faellig', new.due));
  elsif tg_op = 'UPDATE' then
    if new.assignee is distinct from old.assignee then perform pm_log(new.id, 'zugewiesen', new.title, jsonb_build_object('von', old.assignee, 'an', new.assignee)); end if;
    if new.status is distinct from old.status then perform pm_log(new.id, 'status', new.title, jsonb_build_object('von', old.status, 'zu', new.status)); end if;
    if new.due is distinct from old.due then perform pm_log(new.id, 'faellig', new.title, jsonb_build_object('von', old.due, 'zu', new.due)); end if;
    if new.title is distinct from old.title then perform pm_log(new.id, 'umbenannt', new.title, jsonb_build_object('von', old.title)); end if;
    if new.client_id is distinct from old.client_id then perform pm_log(new.id, 'kunde', new.title, jsonb_build_object('von', old.client_id, 'zu', new.client_id, 'name', (select name from clients where id = new.client_id))); end if;
    if new.project_id is distinct from old.project_id then perform pm_log(new.id, 'projekt', new.title, jsonb_build_object('von', old.project_id, 'zu', new.project_id)); end if;
    if new.prio is distinct from old.prio then perform pm_log(new.id, 'prio', new.title, jsonb_build_object('von', old.prio, 'zu', new.prio)); end if;
    if new.note is distinct from old.note then perform pm_log(new.id, 'beschreibung', new.title); end if;
  else
    perform pm_log(null, 'geloescht', old.title);
  end if;
  return null;
end $$;
