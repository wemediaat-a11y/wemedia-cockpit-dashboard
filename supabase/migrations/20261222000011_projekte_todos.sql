-- WEMEDIA Cockpit · Projekte & To-dos (internes Projektmanagement)
-- Aufgaben mit Arbeitsschritten, Kommentaren und lückenlosem Verlauf (per Trigger, nicht vom Browser),
-- Tagesreport (täglich 16:30) und WE-Update (Mittwoch 10:30) mit Themen und Protokoll.
-- Zugriff: nur Team (is_team()), Kunden sehen nichts. Tagesreports: nur die eigene Person und Admin.

create table pm_projects (
  id         bigint generated always as identity primary key,
  name       text not null check (char_length(name) between 1 and 160),
  note       text not null default '',
  client_id  bigint references clients(id) on delete set null,
  status     text not null default 'aktiv' check (status in ('aktiv','pausiert','fertig')),
  lead       uuid references profiles(id) on delete set null,
  due        date,
  created_by uuid default auth.uid() references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table pm_tasks (
  id         bigint generated always as identity primary key,
  project_id bigint references pm_projects(id) on delete set null,
  title      text not null check (char_length(title) between 1 and 300),
  note       text not null default '',
  status     text not null default 'offen' check (status in ('offen','arbeit','pruefung','erledigt')),
  prio       text not null default 'normal' check (prio in ('niedrig','normal','hoch','dringend')),
  assignee   uuid references profiles(id) on delete set null,
  created_by uuid default auth.uid() references profiles(id) on delete set null,
  due        date,
  est_min    int check (est_min is null or est_min between 0 and 100000),
  done_at    timestamptz,
  done_by    uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table pm_steps (
  id         bigint generated always as identity primary key,
  task_id    bigint not null references pm_tasks(id) on delete cascade,
  title      text not null check (char_length(title) between 1 and 300),
  assignee   uuid references profiles(id) on delete set null,
  done       boolean not null default false,
  done_by    uuid references profiles(id) on delete set null,
  done_at    timestamptz,
  pos        int not null default 0,
  created_by uuid default auth.uid() references profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create table pm_comments (
  id         bigint generated always as identity primary key,
  task_id    bigint not null references pm_tasks(id) on delete cascade,
  author     uuid default auth.uid() references profiles(id) on delete set null,
  body       text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);
create table pm_activity (
  id         bigint generated always as identity primary key,
  task_id    bigint references pm_tasks(id) on delete set null,
  actor      uuid references profiles(id) on delete set null,
  kind       text not null,
  title      text not null default '',
  data       jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create table pm_reports (
  id         bigint generated always as identity primary key,
  user_id    uuid not null default auth.uid() references profiles(id) on delete cascade,
  day        date not null,
  items      jsonb not null default '[]',
  note       text not null default '',
  total_min  int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, day)
);
create table pm_topics (
  id         bigint generated always as identity primary key,
  title      text not null check (char_length(title) between 1 and 300),
  note       text not null default '',
  kind       text not null default 'thema' check (kind in ('thema','entwicklung','problem','idee')),
  author     uuid default auth.uid() references profiles(id) on delete set null,
  done       boolean not null default false,
  done_day   date,
  task_id    bigint references pm_tasks(id) on delete set null,
  created_at timestamptz not null default now()
);
create table pm_meetings (
  id         bigint generated always as identity primary key,
  day        date not null unique,
  notes      text not null default '',
  updated_by uuid references profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

create index pm_tasks_assignee on pm_tasks (assignee);
create index pm_tasks_project  on pm_tasks (project_id);
create index pm_tasks_creator  on pm_tasks (created_by);
create index pm_tasks_done_by  on pm_tasks (done_by);
create index pm_steps_task     on pm_steps (task_id);
create index pm_steps_assignee on pm_steps (assignee);
create index pm_comments_task  on pm_comments (task_id);
create index pm_activity_task  on pm_activity (task_id);
create index pm_activity_time  on pm_activity (created_at desc);
create index pm_reports_day    on pm_reports (day);
create index pm_projects_client on pm_projects (client_id);

-- ---------------------------------------------------------------------------
-- Verlauf: schreibt die Datenbank selbst – wer, was, wann. Niemand kann ihn ändern oder löschen.
create function pm_log(p_task bigint, p_kind text, p_title text, p_data jsonb default '{}')
returns void language sql security definer set search_path = public as
  $$ insert into pm_activity (task_id, actor, kind, title, data) values (p_task, auth.uid(), p_kind, coalesce(p_title,''), coalesce(p_data,'{}')) $$;

create function pm_task_before() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null then new.created_by := auth.uid(); end if;
    if new.status = 'erledigt' then new.done_at := now(); new.done_by := auth.uid(); else new.done_at := null; new.done_by := null; end if;
  else
    new.created_by := old.created_by; new.created_at := old.created_at; new.updated_at := now();
    if new.status is distinct from old.status then
      if new.status = 'erledigt' then new.done_at := now(); new.done_by := auth.uid(); else new.done_at := null; new.done_by := null; end if;
    else new.done_at := old.done_at; new.done_by := old.done_by; end if;
  end if;
  return new;
end $$;
create function pm_task_after() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform pm_log(new.id, 'erstellt', new.title, jsonb_build_object('an', new.assignee, 'faellig', new.due));
  elsif tg_op = 'UPDATE' then
    if new.assignee is distinct from old.assignee then perform pm_log(new.id, 'zugewiesen', new.title, jsonb_build_object('von', old.assignee, 'an', new.assignee)); end if;
    if new.status is distinct from old.status then perform pm_log(new.id, 'status', new.title, jsonb_build_object('von', old.status, 'zu', new.status)); end if;
    if new.due is distinct from old.due then perform pm_log(new.id, 'faellig', new.title, jsonb_build_object('von', old.due, 'zu', new.due)); end if;
    if new.title is distinct from old.title then perform pm_log(new.id, 'umbenannt', new.title, jsonb_build_object('von', old.title)); end if;
    if new.project_id is distinct from old.project_id then perform pm_log(new.id, 'projekt', new.title, jsonb_build_object('von', old.project_id, 'zu', new.project_id)); end if;
    if new.prio is distinct from old.prio then perform pm_log(new.id, 'prio', new.title, jsonb_build_object('von', old.prio, 'zu', new.prio)); end if;
    if new.note is distinct from old.note then perform pm_log(new.id, 'beschreibung', new.title); end if;
  else
    perform pm_log(null, 'geloescht', old.title);
  end if;
  return null;
end $$;
create trigger pm_task_b before insert or update on pm_tasks for each row execute function pm_task_before();
create trigger pm_task_a after insert or update or delete on pm_tasks for each row execute function pm_task_after();

create function pm_step_before() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null then new.created_by := auth.uid(); end if;
    if new.done then new.done_by := auth.uid(); new.done_at := now(); else new.done_by := null; new.done_at := null; end if;
  else
    new.created_by := old.created_by; new.created_at := old.created_at; new.task_id := old.task_id;
    if new.done is distinct from old.done then
      if new.done then new.done_by := auth.uid(); new.done_at := now(); else new.done_by := null; new.done_at := null; end if;
    else new.done_by := old.done_by; new.done_at := old.done_at; end if;
  end if;
  return new;
end $$;
create function pm_step_after() returns trigger language plpgsql security definer set search_path = public as $$
declare t text; r pm_steps;
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  select title into t from pm_tasks where id = r.task_id;
  if t is null then return null; end if; -- Aufgabe wird gerade mitgelöscht
  if tg_op = 'INSERT' then
    perform pm_log(r.task_id, 'schritt_neu', t, jsonb_build_object('schritt', r.title, 'an', r.assignee));
  elsif tg_op = 'UPDATE' then
    if new.done is distinct from old.done then perform pm_log(r.task_id, case when new.done then 'schritt_erledigt' else 'schritt_offen' end, t, jsonb_build_object('schritt', r.title)); end if;
    if new.assignee is distinct from old.assignee then perform pm_log(r.task_id, 'schritt_zugewiesen', t, jsonb_build_object('schritt', r.title, 'von', old.assignee, 'an', new.assignee)); end if;
    if new.title is distinct from old.title then perform pm_log(r.task_id, 'schritt_umbenannt', t, jsonb_build_object('schritt', r.title, 'von', old.title)); end if;
  else
    perform pm_log(r.task_id, 'schritt_geloescht', t, jsonb_build_object('schritt', r.title));
  end if;
  return null;
end $$;
create trigger pm_step_b before insert or update on pm_steps for each row execute function pm_step_before();
create trigger pm_step_a after insert or update or delete on pm_steps for each row execute function pm_step_after();

create function pm_comment_before() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then new.author := auth.uid(); end if;
  return new;
end $$;
create function pm_comment_after() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform pm_log(new.task_id, 'kommentar', (select title from pm_tasks where id = new.task_id), jsonb_build_object('text', left(new.body, 160)));
  return null;
end $$;
create trigger pm_comment_b before insert on pm_comments for each row execute function pm_comment_before();
create trigger pm_comment_a after insert on pm_comments for each row execute function pm_comment_after();

create function pm_report_before() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then new.user_id := old.user_id; new.day := old.day; new.created_at := old.created_at;
  elsif auth.uid() is not null then new.user_id := auth.uid(); end if;
  if jsonb_typeof(new.items) <> 'array' then new.items := '[]'; end if;
  new.total_min := coalesce((select sum(least(greatest((x->>'min')::numeric, 0), 1440))::int
                             from jsonb_array_elements(new.items) x where (x->>'min') ~ '^\d+(\.\d+)?$'), 0);
  new.updated_at := now();
  return new;
end $$;
create function pm_report_after() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform pm_log(null, 'tagesreport', '', jsonb_build_object('tag', new.day));
  return null;
end $$;
create trigger pm_report_b before insert or update on pm_reports for each row execute function pm_report_before();
create trigger pm_report_a after insert on pm_reports for each row execute function pm_report_after();

create function pm_touch() returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  if tg_table_name = 'pm_meetings' then new.updated_by := auth.uid(); end if;
  if tg_table_name = 'pm_projects' and tg_op = 'INSERT' and auth.uid() is not null then new.created_by := auth.uid(); end if;
  return new;
end $$;
create trigger pm_project_b before insert or update on pm_projects for each row execute function pm_touch();
create trigger pm_meeting_b before insert or update on pm_meetings for each row execute function pm_touch();

create function pm_topic_before() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null then new.author := auth.uid(); end if;
  else new.author := old.author; new.created_at := old.created_at; end if;
  return new;
end $$;
create trigger pm_topic_b before insert or update on pm_topics for each row execute function pm_topic_before();

revoke execute on function pm_log(bigint, text, text, jsonb), pm_task_before(), pm_task_after(), pm_step_before(), pm_step_after(),
  pm_comment_before(), pm_comment_after(), pm_report_before(), pm_report_after(), pm_touch(), pm_topic_before()
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Rechte
alter table pm_projects enable row level security;
alter table pm_tasks    enable row level security;
alter table pm_steps    enable row level security;
alter table pm_comments enable row level security;
alter table pm_activity enable row level security;
alter table pm_reports  enable row level security;
alter table pm_topics   enable row level security;
alter table pm_meetings enable row level security;

create policy pmp_sel on pm_projects for select to authenticated using (is_team());
create policy pmp_ins on pm_projects for insert to authenticated with check (is_team());
create policy pmp_upd on pm_projects for update to authenticated using (is_team()) with check (is_team());
create policy pmp_del on pm_projects for delete to authenticated using (is_role('admin'));

create policy pmt_sel on pm_tasks for select to authenticated using (is_team());
create policy pmt_ins on pm_tasks for insert to authenticated with check (is_team());
create policy pmt_upd on pm_tasks for update to authenticated using (is_team()) with check (is_team());
create policy pmt_del on pm_tasks for delete to authenticated using (is_role('admin') or (is_team() and created_by = (select auth.uid())));

create policy pms_sel on pm_steps for select to authenticated using (is_team());
create policy pms_ins on pm_steps for insert to authenticated with check (is_team());
create policy pms_upd on pm_steps for update to authenticated using (is_team()) with check (is_team());
create policy pms_del on pm_steps for delete to authenticated using (is_team());

create policy pmc_sel on pm_comments for select to authenticated using (is_team());
create policy pmc_ins on pm_comments for insert to authenticated with check (is_team());
create policy pmc_del on pm_comments for delete to authenticated using (is_role('admin') or (is_team() and author = (select auth.uid())));

create policy pma_sel on pm_activity for select to authenticated using (is_team());

create policy pmr_sel on pm_reports for select to authenticated using (is_role('admin') or (is_team() and user_id = (select auth.uid())));
create policy pmr_ins on pm_reports for insert to authenticated with check (is_team() and user_id = (select auth.uid()));
create policy pmr_upd on pm_reports for update to authenticated using (is_team() and user_id = (select auth.uid())) with check (is_team() and user_id = (select auth.uid()));

create policy pmo_sel on pm_topics for select to authenticated using (is_team());
create policy pmo_ins on pm_topics for insert to authenticated with check (is_team());
create policy pmo_upd on pm_topics for update to authenticated using (is_team()) with check (is_team());
create policy pmo_del on pm_topics for delete to authenticated using (is_role('admin') or (is_team() and author = (select auth.uid())));

create policy pmm_sel on pm_meetings for select to authenticated using (is_team());
create policy pmm_ins on pm_meetings for insert to authenticated with check (is_team());
create policy pmm_upd on pm_meetings for update to authenticated using (is_team()) with check (is_team());

revoke all on pm_projects, pm_tasks, pm_steps, pm_comments, pm_activity, pm_reports, pm_topics, pm_meetings from anon;
revoke insert, update, delete on pm_activity from authenticated;

-- Echtzeit
alter publication supabase_realtime add table pm_projects, pm_tasks, pm_steps, pm_comments, pm_activity, pm_reports, pm_topics, pm_meetings;
