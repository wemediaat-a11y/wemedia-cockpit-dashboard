// WEMEDIA Cockpit · Projekte & To-dos (internes Projektmanagement)
// Aufgaben mit Arbeitsschritten, Kommentaren und Verlauf · Tagesreport (täglich 16:30) · WE-Update (Mittwoch 10:30).
// Live: eigene Tabellen pm_* in Supabase, jede Änderung einzeln gespeichert, Verlauf schreibt die Datenbank selbst.
// Mit ?demo=1 liegt alles wie der Rest der Demo im Browser.
const PM = { ready: false, loading: false, err: null, tab: 'meine', cur: null, chan: null, tick: 0,
  projects: [], tasks: [], steps: [], comments: [], activity: [], reports: [], topics: [], meetings: [],
  f: { who: 'alle', proj: 'alle', kunde: 'alle', act: 'alle' }, qa: { title: '', who: null, due: '', proj: '', kunde: '' }, tmp: { step: '', cmt: '', topic: '' },
  draft: null, repDay: null, notes: {} };
const PM_T = { projects: 'pm_projects', tasks: 'pm_tasks', steps: 'pm_steps', comments: 'pm_comments', activity: 'pm_activity', reports: 'pm_reports', topics: 'pm_topics', meetings: 'pm_meetings' };
const PM_STATUS = [['offen', 'Offen'], ['arbeit', 'In Arbeit'], ['pruefung', 'Prüfung'], ['erledigt', 'Erledigt']];
const PM_SN = Object.fromEntries(PM_STATUS);
const PM_PRIO = [['dringend', 'Priorität 01'], ['hoch', 'Priorität 02'], ['normal', 'Priorität 03'], ['niedrig', 'Priorität 04']];
const PM_PN = Object.fromEntries(PM_PRIO);
const PM_KIND = { thema: ['Thema', 'acc'], entwicklung: ['Entwicklung', 'blue'], problem: ['Problem', 'rose'], idee: ['Idee', 'violet'] };
const PM_MIN = [15, 30, 45, 60, 90, 120, 180, 240, 300, 360, 480];
const PM_REPORT = 16 * 60 + 30, PM_MEET = { dow: 3, min: 10 * 60 + 30 }; // Tagesreport 16:30 · WE-Update Mittwoch 10:30

// ---------- Helfer ----------
const pmISO = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const pmToday = () => pmISO(new Date());
const pmAdd = (iso, n) => { const d = new Date(iso + 'T12:00'); d.setDate(d.getDate() + n); return pmISO(d); };
const pmDow = (iso) => new Date(iso + 'T12:00').getDay();
const pmDay = (ts) => (ts ? pmISO(new Date(ts)) : '');
const pmHM = () => { const n = new Date(); return n.getHours() * 60 + n.getMinutes(); };
const pmClock = (ts) => new Date(ts).toLocaleTimeString('de-AT', { hour: '2-digit', minute: '2-digit' });
const pmLong = (iso) => new Date(iso + 'T12:00').toLocaleDateString('de-AT', { weekday: 'long', day: 'numeric', month: 'long' });
const pmShort = (iso) => new Date(iso + 'T12:00').toLocaleDateString('de-AT', { weekday: 'short', day: 'numeric', month: 'short' });
function pmWhen(ts) { const d = pmDay(ts), td = pmToday(); return (d === td ? 'heute' : d === pmAdd(td, -1) ? 'gestern' : dDE(d)) + ' ' + pmClock(ts); }
function pmDur(m) { m = Math.round(+m || 0); const h = Math.floor(m / 60), r = m % 60; return h ? h + ' h' + (r ? ' ' + r + ' min' : '') : r + ' min'; }
const pmHrs = (m) => (m ? (m / 60).toLocaleString('de-AT', { maximumFractionDigits: 1 }) + ' h' : '–');
const pmLive = () => typeof LIVE !== 'undefined' && LIVE && !!sb && !!S && !!S.me;
const pmMe = () => (pmLive() ? S.me.id : (me() && me().user ? me().user.id : null));
const pmAdmin = () => (pmLive() ? S.me.role === 'admin' : S.role === 'admin');
const pmHas = () => !!(S && S.role && S.access && (S.access[S.role] || []).includes('projekte'));
function pmTeam() { const live = pmLive(); return (S.users || []).filter((u) => u.role !== 'kunde' && (!live || u.uid)).map((u) => ({ uid: live ? u.uid : u.id, name: u.name, first: String(u.name || '').split(' ')[0], ini: u.id, role: u.role })); }
const pmU = (uid) => pmTeam().find((u) => u.uid === uid) || null;
const pmName = (uid) => { const u = pmU(uid); return u ? u.first : 'Niemand'; };
const pmAv = (uid, cls) => { const u = pmU(uid); return `<span class="avatar sm pm-av ${u ? (uid === pmMe() ? 'me' : '') : 'none'} ${cls || ''}" title="${u ? esc(u.name) : 'Niemand zugewiesen'}">${u ? teamBild(u.name, esc(u.ini)) : '?'}</span>`; };
const pmTask = (id) => PM.tasks.find((t) => t.id == id);
const pmProj = (id) => PM.projects.find((p) => p.id == id);
const pmStepsOf = (id) => PM.steps.filter((s) => s.task_id == id).sort((a, b) => a.pos - b.pos || a.id - b.id);
const pmCmtsOf = (id) => PM.comments.filter((c) => c.task_id == id).sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
const pmOpen = (t) => t.status !== 'erledigt';
const pmPrioN = (t) => PM_PRIO.findIndex((p) => p[0] === t.prio);
const pmSort = (a, b) => (a.due || '9999').localeCompare(b.due || '9999') || pmPrioN(a) - pmPrioN(b) || a.id - b.id;
const pmMyReport = (day, uid) => PM.reports.find((r) => r.user_id === (uid || pmMe()) && r.day === day);
const pmMeetDay = () => { const td = pmToday(), d = pmDow(td); return pmAdd(td, (PM_MEET.dow - d + 7) % 7); };
const pmWho = (sel, id, none) => `<select id="${id}" ${id.startsWith('pm-q') ? '' : 'class="pm-in"'}>${none ? `<option value="">${none}</option>` : ''}${pmTeam().map((u) => `<option value="${esc(u.uid)}" ${u.uid === sel ? 'selected' : ''}>${esc(u.first)}${u.uid === pmMe() ? ' (ich)' : ''}</option>`).join('')}</select>`;
// Kunde einer Aufgabe: eigener Kunde, sonst der Kunde des Projekts
const pmClients = () => allClients().sort((a, b) => String(a.name).localeCompare(String(b.name), 'de'));
const pmCliId = (t) => (t && (t.client_id || (pmProj(t.project_id) || {}).client_id)) || null;
const pmCli = (t) => { const id = pmCliId(t); return id ? cl(id) || null : null; };
const pmCliSel = (sel, id, none) => `<select id="${id}" ${id.startsWith('pm-q') ? '' : 'class="pm-in"'} title="Kunde"><option value="">${none || 'Ohne Kunde'}</option>${pmClients().map((c) => `<option value="${c.id}" ${c.id == sel ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>`;
const pmItCliId = (it) => ('client_id' in it ? it.client_id : pmCliId(pmTask(it.task_id))) || null;
const pmProjSel = (sel, id) => `<select id="${id}" ${id.startsWith('pm-q') ? '' : 'class="pm-in"'}><option value="">Ohne Projekt</option>${PM.projects.filter((p) => p.status !== 'fertig' || p.id == sel).map((p) => `<option value="${p.id}" ${p.id == sel ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>`;
function pmDue(t) { if (!t.due) return ''; const td = pmToday(), o = pmOpen(t); const c = o && t.due < td ? 'late' : o && t.due === td ? 'today' : ''; return `<span class="pm-due ${c}">${c === 'late' ? 'überfällig · ' : ''}${t.due === td ? 'heute' : t.due === pmAdd(td, 1) ? 'morgen' : dDE(t.due)}</span>`; }

// ---------- Daten ----------
const pmDemo = () => !(typeof LIVE !== 'undefined' && LIVE);
function pmBind() { if (!pmDemo()) return; S.pm = S.pm || {}; for (const k in PM_T) PM[k] = S.pm[k] = S.pm[k] || []; PM.ready = true; }
async function pmLoad(force) {
  if (!pmLive()) { pmBind(); return; }
  if (PM.loading || (PM.ready && !force)) return;
  PM.loading = true; PM.err = null;
  try {
    const d90 = pmAdd(pmToday(), -90), d45 = pmAdd(pmToday(), -45);
    const res = await Promise.all([
      sb.from('pm_projects').select('*').order('id'),
      sb.from('pm_tasks').select('*').or(`status.neq.erledigt,done_at.gte.${d90}`).order('id').limit(2000),
      sb.from('pm_steps').select('*').order('id').limit(5000),
      sb.from('pm_comments').select('*').order('id', { ascending: false }).limit(2000),
      sb.from('pm_activity').select('*').order('id', { ascending: false }).limit(500),
      sb.from('pm_reports').select('*').gte('day', d45).order('day'),
      sb.from('pm_topics').select('*').order('id').limit(500),
      sb.from('pm_meetings').select('*').order('day', { ascending: false }).limit(26)]);
    for (const r of res) if (r.error) throw r.error;
    Object.keys(PM_T).forEach((k, i) => { PM[k] = res[i].data || []; });
    PM.ready = true; pmSubscribe();
  } catch (e) { console.warn('Projekte', e); PM.err = e.message || String(e); }
  finally { PM.loading = false; }
}
function pmSubscribe() { if (PM.chan || !pmLive()) return; PM.chan = sb.channel('cockpit-pm'); for (const k in PM_T) PM.chan.on('postgres_changes', { event: '*', schema: 'public', table: PM_T[k] }, (p) => pmApply(k, p)); PM.chan.subscribe(); }
function pmPut(k, row) { if (!row) return null; const i = PM[k].findIndex((x) => x.id == row.id); if (i >= 0) return Object.assign(PM[k][i], row); PM[k].push(row); return row; }
function pmDrop(k, id) { const i = PM[k].findIndex((x) => x.id == id); if (i >= 0) PM[k].splice(i, 1); }
let pmRT = 0;
function pmApply(k, p) {
  if (p.eventType === 'DELETE') { pmDrop(k, p.old && p.old.id); if (k === 'tasks' && p.old) { PM.steps = PM.steps.filter((s) => s.task_id != p.old.id); PM.comments = PM.comments.filter((c) => c.task_id != p.old.id); } } else pmPut(k, p.new);
  clearTimeout(pmRT); pmRT = setTimeout(() => { pmRefresh(); pmTick(); }, 150);
}
async function pmFresh() {
  if (!pmLive() || !PM.ready || Date.now() - (PM.freshAt || 0) < 8000) return; PM.freshAt = Date.now();
  const { data, error } = await sb.from('pm_activity').select('*').order('id', { ascending: false }).limit(200); if (error || !data) return;
  let ch = 0; data.forEach((row) => { if (!PM.activity.some((x) => x.id == row.id)) ch++; pmPut('activity', row); }); if (ch) { if (PM.draft && !PM.draft.saved && !PM.draft.edited) PM.draft = null; pmRefresh(); }
}
const pmFail = (error) => { toast('Nicht gespeichert: ' + (error.message || error), 6000); return null; };
function pmLog(task_id, kind, title, data) { PM.activity.push({ id: uid(), task_id, actor: pmMe(), kind, title: title || '', data: data || {}, created_at: new Date().toISOString() }); }
// Anlegen
async function pmIns(k, row) {
  if (pmLive()) { const { data, error } = await sb.from(PM_T[k]).insert(row).select().single(); if (error) return pmFail(error); return pmPut(k, data); }
  const now = new Date().toISOString(), meId = pmMe(); let r;
  if (k === 'tasks') { r = Object.assign({ id: uid(), project_id: null, client_id: null, note: '', status: 'offen', prio: 'normal', assignee: null, due: null, est_min: null }, row, { created_by: meId, created_at: now, updated_at: now }); r.done_at = r.status === 'erledigt' ? now : null; r.done_by = r.done_at ? meId : null; pmLog(r.id, 'erstellt', r.title, { an: r.assignee, faellig: r.due }); }
  else if (k === 'steps') { r = Object.assign({ id: uid(), assignee: null, done: false, done_by: null, done_at: null, pos: 0 }, row, { created_by: meId, created_at: now }); pmLog(r.task_id, 'schritt_neu', (pmTask(r.task_id) || {}).title, { schritt: r.title, an: r.assignee }); }
  else if (k === 'comments') { r = Object.assign({ id: uid() }, row, { author: meId, created_at: now }); pmLog(r.task_id, 'kommentar', (pmTask(r.task_id) || {}).title, { text: String(r.body).slice(0, 160) }); }
  else if (k === 'projects') r = Object.assign({ id: uid(), note: '', client_id: null, status: 'aktiv', lead: null, due: null }, row, { created_by: meId, created_at: now, updated_at: now });
  else if (k === 'topics') r = Object.assign({ id: uid(), note: '', kind: 'thema', done: false, done_day: null, task_id: null }, row, { author: meId, created_at: now });
  else r = Object.assign({ id: uid() }, row, { created_at: now });
  PM[k].push(r); save(); return r;
}
// Ändern
async function pmUpd(k, id, patch) {
  const cur = PM[k].find((x) => x.id == id); if (!cur) return null;
  if (pmLive()) { const { data, error } = await sb.from(PM_T[k]).update(patch).eq('id', id).select().single(); if (error) return pmFail(error); return pmPut(k, data); }
  const old = Object.assign({}, cur), now = new Date().toISOString(), meId = pmMe(); Object.assign(cur, patch);
  if (k === 'tasks') { cur.updated_at = now;
    if (cur.assignee !== old.assignee) pmLog(id, 'zugewiesen', cur.title, { von: old.assignee, an: cur.assignee });
    if (cur.status !== old.status) { cur.done_at = cur.status === 'erledigt' ? now : null; cur.done_by = cur.done_at ? meId : null; pmLog(id, 'status', cur.title, { von: old.status, zu: cur.status }); }
    if ((cur.due || null) !== (old.due || null)) pmLog(id, 'faellig', cur.title, { von: old.due, zu: cur.due });
    if (cur.title !== old.title) pmLog(id, 'umbenannt', cur.title, { von: old.title });
    if ((cur.project_id || null) != (old.project_id || null)) pmLog(id, 'projekt', cur.title, { von: old.project_id, zu: cur.project_id });
    if ((cur.client_id || null) != (old.client_id || null)) pmLog(id, 'kunde', cur.title, { von: old.client_id, zu: cur.client_id, name: cur.client_id ? (cl(cur.client_id) || {}).name : null });
    if (cur.prio !== old.prio) pmLog(id, 'prio', cur.title, { von: old.prio, zu: cur.prio });
    if (cur.note !== old.note) pmLog(id, 'beschreibung', cur.title); }
  if (k === 'steps') { const t = (pmTask(cur.task_id) || {}).title;
    if (cur.done !== old.done) { cur.done_by = cur.done ? meId : null; cur.done_at = cur.done ? now : null; pmLog(cur.task_id, cur.done ? 'schritt_erledigt' : 'schritt_offen', t, { schritt: cur.title }); }
    if (cur.assignee !== old.assignee) pmLog(cur.task_id, 'schritt_zugewiesen', t, { schritt: cur.title, von: old.assignee, an: cur.assignee });
    if (cur.title !== old.title) pmLog(cur.task_id, 'schritt_umbenannt', t, { schritt: cur.title, von: old.title }); }
  save(); return cur;
}
// Löschen
async function pmDel(k, id) {
  const cur = PM[k].find((x) => x.id == id); if (!cur) return false;
  if (pmLive()) { const { data, error } = await sb.from(PM_T[k]).delete().eq('id', id).select('id'); if (error) return !!pmFail(error); if (!data || !data.length) { toast('Das darfst du nicht löschen', 4000); return false; } }
  else { if (k === 'tasks') { PM.activity.forEach((a) => { if (a.task_id == id) a.task_id = null; }); pmLog(null, 'geloescht', cur.title); } if (k === 'steps') pmLog(cur.task_id, 'schritt_geloescht', (pmTask(cur.task_id) || {}).title, { schritt: cur.title }); }
  pmDrop(k, id);
  if (k === 'tasks') { PM.steps = PM.steps.filter((s) => s.task_id != id); PM.comments = PM.comments.filter((c) => c.task_id != id); if (!pmLive()) { S.pm.steps = PM.steps; S.pm.comments = PM.comments; } }
  if (!pmLive()) save();
  return true;
}
async function pmSaveReport(day, items, note) {
  items = items.filter((x) => String(x.text || '').trim()).map((x) => ({ text: String(x.text).trim().slice(0, 300), min: +x.min || 0, task_id: x.task_id || null, client_id: pmItCliId(x) }));
  if (pmLive()) { const { data, error } = await sb.from('pm_reports').upsert({ user_id: pmMe(), day, items, note: note || '' }, { onConflict: 'user_id,day' }).select().single(); if (error) return pmFail(error); return pmPut('reports', data); }
  const now = new Date().toISOString(); let r = pmMyReport(day); const tot = items.reduce((a, x) => a + x.min, 0);
  if (r) Object.assign(r, { items, note: note || '', total_min: tot, updated_at: now }); else { r = { id: uid(), user_id: pmMe(), day, items, note: note || '', total_min: tot, created_at: now, updated_at: now }; PM.reports.push(r); pmLog(null, 'tagesreport', '', { tag: day }); }
  save(); return r;
}
async function pmSaveMeeting(day, notes) {
  if (pmLive()) { const { data, error } = await sb.from('pm_meetings').upsert({ day, notes }, { onConflict: 'day' }).select().single(); if (error) return pmFail(error); return pmPut('meetings', data); }
  let m = PM.meetings.find((x) => x.day === day); const now = new Date().toISOString();
  if (m) Object.assign(m, { notes, updated_by: pmMe(), updated_at: now }); else { m = { id: uid(), day, notes, updated_by: pmMe(), updated_at: now }; PM.meetings.push(m); }
  save(); return m;
}

// ---------- Tagesreport: Vorschlag aus dem eigenen Verlauf des Tages ----------
function pmSuggest(day) {
  const meId = pmMe(), map = new Map();
  PM.activity.filter((a) => a.actor === meId && a.task_id && pmDay(a.created_at) === day).sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))).forEach((a) => {
    const o = map.get(a.task_id) || { id: a.task_id, title: a.title, done: false, steps: [], touched: false }, d = a.data || {};
    if (a.kind === 'status') { o.done = d.zu === 'erledigt'; o.touched = true; }
    else if (a.kind === 'schritt_erledigt') o.steps.push(d.schritt);
    else if (!['erstellt', 'zugewiesen', 'faellig', 'prio', 'projekt', 'kunde', 'umbenannt', 'schritt_zugewiesen'].includes(a.kind)) o.touched = true;
    if (o.done || o.steps.length || o.touched) map.set(a.task_id, o);
  });
  return [...map.values()].map((o) => { const t = pmTask(o.id), title = t ? t.title : o.title; return { task_id: o.id, text: o.done ? `${title} – erledigt` : o.steps.length ? `${title}: ${[...new Set(o.steps)].join(', ')}` : `${title} – weitergearbeitet`, min: o.done && t && t.est_min ? Math.min(480, t.est_min) : 30 }; });
}
function pmDraft(day) {
  const ex = pmMyReport(day);
  if (ex) return { uid: pmMe(), day, saved: true, items: (ex.items || []).map((x) => Object.assign({}, x)), note: ex.note || '' };
  const items = pmSuggest(day); return { uid: pmMe(), day, saved: false, auto: items.length, items: items.length ? items : [{ text: '', min: 30 }], note: '' };
}

// ---------- Rahmen ----------
function rProjekte() {
  pmBind(); const root = $('#pm-root'); if (!root) return;
  if (!root.dataset.on) {
    root.dataset.on = '1';
    root.innerHTML = `<div class="hero pm-hero"><div><div class="pills"><span>Modul · Teamarbeit</span><span id="pm-date"></span></div><h1>Projekte & To-dos</h1><p>Aufgaben im Team verteilen, Arbeitsschritte dokumentieren, miteinander schreiben – dazu der <b>Tagesreport um 16:30</b> und das <b>WE-Update jeden Mittwoch um 10:30</b>.</p>
      <div class="actions"><button class="btn primary" data-pma="new-task"><svg class="i" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>Neue Aufgabe</button><button class="btn" data-pmt="report">Tagesreport</button><button class="btn" data-pmt="weupdate">WE-Update</button></div></div>
      <div class="iso" data-iso="projekte" data-iso-bg="0" data-iso-cap="0"></div></div>
      <div class="grid g-4 pm-kpis" id="pm-kpis" style="margin-bottom:var(--gap)"></div>
      <div class="toolbar"><div class="tabs" id="pm-tabs"></div><div class="actions"><button class="btn sm" data-pma="new-proj">+ Projekt</button><button class="btn sm primary" data-pma="new-task">+ Aufgabe</button></div></div>
      <div id="pm-body"></div>`;
    if (window.isoMount) isoMount(root);
  }
  if (!PM.ready && !PM.loading) pmLoad().then(() => { pmRefresh(); pmTick(); });
  pmRefresh();
}
function pmRefresh() {
  pmBadge();
  const view = $('#v-projekte'); const on = view && view.classList.contains('active') && $('#pm-body');
  const a = document.activeElement; let keep = null;
  if (a && a.id && /INPUT|TEXTAREA|SELECT/.test(a.tagName) && (a.closest('#v-projekte') || a.closest('#pm-task'))) keep = { id: a.id, v: a.value, s: a.selectionStart, e: a.selectionEnd, sel: a.tagName === 'SELECT' || a.type === 'date' };
  if (on) { pmHead(); pmBody(); }
  if ($('#pm-task')) pmDrawer();
  if (keep) { const n = document.getElementById(keep.id); if (n) { if (!keep.sel) n.value = keep.v; n.focus(); try { if (keep.s != null && !keep.sel) n.setSelectionRange(keep.s, keep.e); } catch (e) {} } }
}
const pmNavN = () => (PM.ready ? PM.tasks.filter((t) => t.assignee === pmMe() && pmOpen(t)).length : 0);
function pmNavCnt() { const n = pmNavN(); return `<span class="cnt pm" id="nav-pm" ${n ? '' : 'hidden'}>${n}</span>`; }
function pmBadge() { const e = $('#nav-pm'); if (!e) return; const n = pmNavN(); e.textContent = n; e.hidden = !n; }
function pmHead() {
  const td = pmToday(), meId = pmMe(), mine = PM.tasks.filter((t) => t.assignee === meId && pmOpen(t)), late = mine.filter((t) => t.due && t.due < td).length, tod = mine.filter((t) => t.due === td).length;
  const open = PM.tasks.filter(pmOpen), rep = pmMyReport(td), md = pmMeetDay(), dd = Math.round((new Date(md + 'T12:00') - new Date(td + 'T12:00')) / 864e5), nt = PM.topics.filter((x) => !x.done).length, wd = pmDow(td) >= 1 && pmDow(td) <= 5, due = wd && !rep && pmHM() >= PM_REPORT;
  $('#pm-date').textContent = pmLong(td);
  $('#pm-kpis').innerHTML = [
    ['meine', 'Meine offenen To-dos', mine.length, late ? `${late} überfällig · ${tod} heute fällig` : tod ? `${tod} heute fällig` : 'nichts überfällig', late ? 'hot' : ''],
    ['board', 'Im Team offen', open.length, `${open.filter((t) => t.status === 'arbeit').length} in Arbeit · ${open.filter((t) => t.status === 'pruefung').length} in Prüfung`, ''],
    ['report', 'Tagesreport heute', rep ? 'Abgegeben' : wd ? 'Offen' : 'Wochenende', rep ? `${pmDur(rep.total_min)} · um ${pmClock(rep.updated_at || rep.created_at)}` : wd ? (due ? 'Jetzt fällig – bitte ausfüllen' : 'fällig um 16:30') : 'kein Report nötig', rep ? 'ok' : due ? 'hot' : ''],
    ['weupdate', 'Nächstes WE-Update', dd === 0 ? 'Heute' : dd === 1 ? 'Morgen' : pmShort(md), `10:30 Uhr · ${nt} ${nt === 1 ? 'Thema' : 'Themen'} auf der Agenda`, dd === 0 && pmHM() < PM_MEET.min + 60 ? 'hot' : '']
  ].map((x) => `<div class="card kpi ${x[4]}" data-pmt="${x[0]}"><div class="k">${x[1]}</div><div class="v num">${x[2]}</div><div class="d">${x[3]}</div></div>`).join('');
  $('#pm-tabs').innerHTML = [['meine', 'Meine To-dos', mine.length], ['board', 'Board', open.length], ['projekte', 'Projekte', PM.projects.filter((p) => p.status === 'aktiv').length], ['report', 'Tagesreport', 0], ['weupdate', 'WE-Update', nt], ['verlauf', 'Verlauf', 0]]
    .map((x) => `<button data-pmt="${x[0]}" class="${PM.tab === x[0] ? 'active' : ''}">${x[1]}${x[2] ? ` <span class="n">${x[2]}</span>` : ''}</button>`).join('');
}
function pmBody() {
  const b = $('#pm-body'); if (!b) return;
  if (PM.err) { b.innerHTML = `<div class="card"><h2 style="font-size:17px;margin-bottom:6px">Projekte & To-dos konnten nicht geladen werden</h2><p class="pm-note">${esc(PM.err)}</p><button class="btn primary" data-pma="reload" style="margin-top:10px">Nochmal versuchen</button></div>`; return; }
  if (!PM.ready) { b.innerHTML = '<div class="card pm-empty">Lädt …</div>'; return; }
  b.innerHTML = ({ meine: pmVMine, board: pmVBoard, projekte: pmVProj, report: pmVReport, weupdate: pmVMeet, verlauf: pmVFeed }[PM.tab] || pmVMine)();
}

// ---------- Ansichten ----------
function pmRow(t, o) {
  o = o || {}; const st = pmStepsOf(t.id), dn = st.filter((s) => s.done).length, nc = pmCmtsOf(t.id).length, p = pmProj(t.project_id), done = !pmOpen(t);
  const k = pmCli(t), meta = [k ? `<span class="pm-cli">${esc(k.name)}</span>` : '', p ? `<span class="pm-proj">${esc(p.name)}</span>` : '', !done && t.status !== 'offen' ? PM_SN[t.status] : '', st.length ? `${dn}/${st.length} Schritte` : '', nc ? `${nc} ${nc === 1 ? 'Kommentar' : 'Kommentare'}` : '', o.from && t.created_by !== t.assignee ? 'von ' + esc(pmName(t.created_by)) : '', o.step ? 'Dein Schritt: ' + esc(o.step) : ''].filter(Boolean).join(' · ');
  return `<div class="pm-row ${done ? 'done' : ''}" data-pmopen="${t.id}"><button class="pm-check ${done ? 'on' : ''}" data-pmdone="${t.id}" title="${done ? 'Wieder öffnen' : 'Als erledigt abhaken'}"></button><div class="mid"><div class="t">${esc(t.title)}</div>${meta ? `<div class="s">${meta}</div>` : ''}</div>${!done && (t.prio === 'dringend' || t.prio === 'hoch') ? `<span class="pill ${t.prio === 'dringend' ? 'rose' : 'warn'}">${PM_PN[t.prio]}</span>` : ''}${pmDue(t)}${o.who === false ? '' : pmAv(t.assignee)}</div>`;
}
const pmGroup = (title, list, o, empty) => (list.length || empty ? `<div class="section-title">${title}${list.length ? ' · ' + list.length : ''}</div><div class="pm-list">${list.map((t) => pmRow(t, o)).join('') || `<div class="pm-empty">${empty}</div>`}</div>` : '');
// Aus Social Media: was für die eigene Rolle gerade ansteht. Wird live aus den Beiträgen gelesen –
// nichts doppelt zu pflegen; der Eintrag verschwindet, sobald die Beiträge weitergegeben sind.
function pmSocial() {
  const role = S.role, ps = S.posts || [];
  const by = (list) => { const m = new Map(); list.forEach((p) => { const c = cl(p.client); if (!c) return; const g = m.get(c.id) || { c, ps: [] }; g.ps.push(p); m.set(c.id, g); }); return [...m.values()]; };
  if (role === 'grafik') return by(ps.filter((p) => ['briefing', 'produktion'].includes(p.status))).map((g) => { const due = g.ps.map((p) => shift(p.date, -6)).sort()[0], kor = g.ps.filter((p) => p.korrektur).length; return { c: g.c, n: g.ps.length, due, late: due < pmToday(), text: `${g.ps.length} ${g.ps.length === 1 ? 'Beitrag' : 'Beiträge'} gestalten`, sub: `erste Abgabe ${dDE(due)}${kor ? ` · ${kor} mit Korrektur` : ''}`, go: 'grafik', btn: 'Zur Queue' }; }).sort((a, b) => a.due.localeCompare(b.due));
  if (role === 'smm') return by(ps.filter((p) => p.status === 'intern')).map((g) => { const due = g.ps.map((p) => shift(p.date, -3)).sort()[0]; return { c: g.c, n: g.ps.length, due, late: due < pmToday(), text: `${g.ps.length} ${g.ps.length === 1 ? 'Beitrag' : 'Beiträge'} intern prüfen`, sub: `Kundenfreigabe bis ${dDE(due)}`, go: 'plan:' + g.c.id, btn: 'Zum Kunden' }; }).sort((a, b) => a.due.localeCompare(b.due));
  return [];
}
function pmVMine() {
  const meId = pmMe(), td = pmToday(), wk = pmAdd(td, 7), mine = PM.tasks.filter((t) => t.assignee === meId && pmOpen(t)).sort(pmSort);
  const g = { late: [], today: [], week: [], later: [] }; mine.forEach((t) => (!t.due ? g.later : t.due < td ? g.late : t.due === td ? g.today : t.due <= wk ? g.week : g.later).push(t));
  const deleg = PM.tasks.filter((t) => t.created_by === meId && t.assignee && t.assignee !== meId && pmOpen(t)).sort(pmSort);
  const free = PM.tasks.filter((t) => !t.assignee && pmOpen(t)).sort(pmSort);
  const doneT = PM.tasks.filter((t) => !pmOpen(t) && t.done_by === meId && pmDay(t.done_at) === td);
  const mySteps = PM.steps.filter((s) => s.assignee === meId && !s.done).map((s) => ({ s, t: pmTask(s.task_id) })).filter((x) => x.t && pmOpen(x.t) && x.t.assignee !== meId);
  const soc = pmSocial();
  const q = PM.qa, load = pmTeam().map((u) => ({ u, n: PM.tasks.filter((t) => t.assignee === u.uid && pmOpen(t)).length })), mx = Math.max(1, ...load.map((x) => x.n));
  return `<div class="grid g-12"><div class="c-8">
    <form class="pm-quick" data-pmform="quick"><input class="t" id="pm-q-title" placeholder="Neue Aufgabe … mit Enter anlegen" value="${esc(q.title)}" autocomplete="off">${pmWho(q.who || meId, 'pm-q-who')}<input type="date" id="pm-q-due" value="${esc(q.due)}" title="Fällig am">${pmClients().length ? pmCliSel(q.kunde, 'pm-q-kunde') : ''}${pmProjSel(q.proj, 'pm-q-proj')}<button class="btn primary" type="submit">Anlegen</button></form>
    ${soc.length ? `<div class="section-title">Aus Social Media · ${soc.reduce((a, x) => a + x.n, 0)}</div><div class="pm-list">${soc.map((x) => `<div class="pm-row soc" data-go="${x.go}"><span class="pm-socic">✦</span><div class="mid"><div class="t">${esc(x.text)}</div><div class="s"><span class="pm-cli">${esc(x.c.name)}</span> · ${x.sub}</div></div><span class="pill ${x.late ? 'rose' : ''}">${x.late ? 'überfällig' : esc(x.btn) + ' →'}</span></div>`).join('')}</div>` : ''}
    ${mine.length || soc.length ? '' : '<div class="pm-list"><div class="pm-empty">Du hast gerade keine offenen To-dos. Oben kannst du eine Aufgabe anlegen – für dich oder für jemanden im Team.</div></div>'}
    ${pmGroup('Überfällig', g.late, { from: 1, who: false })}${pmGroup('Heute', g.today, { from: 1, who: false })}${pmGroup('Diese Woche', g.week, { from: 1, who: false })}${pmGroup(g.late.length + g.today.length + g.week.length ? 'Später · ohne Termin' : 'Offen', g.later, { from: 1, who: false })}
    ${mySteps.length ? `<div class="section-title">Meine Arbeitsschritte in Aufgaben anderer · ${mySteps.length}</div><div class="pm-list">${mySteps.map((x) => pmRow(x.t, { step: x.s.title })).join('')}</div>` : ''}
    ${pmGroup('Von mir vergeben · wartet auf andere', deleg, {})}${pmGroup('Noch niemandem zugewiesen', free, {})}${pmGroup('Heute erledigt', doneT, { who: false })}
  </div><div class="c-4">
    <div class="card"><div class="card-head"><div><h2>Auslastung im Team</h2><div class="sub">Offene Aufgaben je Person</div></div></div>${load.map((x) => `<div class="row-list"><div class="row" style="border:0;padding:7px 0">${pmAv(x.u.uid)}<div style="flex:1;min-width:0"><div class="t" style="font-size:13.5px">${esc(x.u.first)}</div><div class="bar" style="margin-top:5px"><i style="width:${Math.round((x.n / mx) * 100)}%"></i></div></div><b class="num">${x.n}</b></div></div>`).join('')}</div>
    <div class="card" style="margin-top:var(--gap)"><div class="card-head"><h2>So funktioniert's</h2></div><div class="pm-note"><b>Zuschieben:</b> Aufgabe anlegen und die Person auswählen – sie sieht sie sofort bei „Meine To-dos“.<br><b>Schritte:</b> In der Aufgabe einzelne Arbeitsschritte anlegen und je Schritt eine Person eintragen.<br><b>Verlauf:</b> Wer was wann gemacht hat, wird automatisch mitgeschrieben.<br><b>16:30:</b> Das Cockpit erinnert an den Tagesreport und füllt ihn aus deinem Tag vor.</div></div>
  </div></div>`;
}
function pmCard(t) {
  const st = pmStepsOf(t.id), dn = st.filter((s) => s.done).length, p = pmProj(t.project_id), nc = pmCmtsOf(t.id).length, k = pmCli(t);
  return `<div class="pm-card" draggable="true" data-pmdrag="${t.id}" data-pmopen="${t.id}"><div class="t">${esc(t.title)}</div>${st.length ? `<div class="bar"><i style="width:${Math.round((dn / st.length) * 100)}%"></i></div>` : ''}<div class="m">${k ? `<span class="pill pm-clip">${esc(k.name)}</span>` : ''}${p ? `<span class="pill">${esc(p.name)}</span>` : ''}${pmOpen(t) && (t.prio === 'dringend' || t.prio === 'hoch') ? `<span class="pill ${t.prio === 'dringend' ? 'rose' : 'warn'}">${PM_PN[t.prio]}</span>` : ''}${pmDue(t)}${st.length ? `<span>${dn}/${st.length}</span>` : ''}${nc ? `<span>💬 ${nc}</span>` : ''}${pmAv(t.assignee)}</div></div>`;
}
function pmVBoard() {
  const f = PM.f, d14 = pmAdd(pmToday(), -14);
  const list = PM.tasks.filter((t) => (f.who === 'alle' || (f.who === 'none' ? !t.assignee : t.assignee === f.who)) && (f.proj === 'alle' || (f.proj === 'none' ? !t.project_id : t.project_id == f.proj)) && (f.kunde === 'alle' || (f.kunde === 'none' ? !pmCliId(t) : pmCliId(t) == f.kunde)) && (pmOpen(t) || pmDay(t.done_at) >= d14));
  return `<div class="pm-filter"><select class="sel" id="pm-f-who"><option value="alle">Alle Personen</option>${pmTeam().map((u) => `<option value="${esc(u.uid)}" ${f.who === u.uid ? 'selected' : ''}>${esc(u.first)}</option>`).join('')}<option value="none" ${f.who === 'none' ? 'selected' : ''}>Nicht zugewiesen</option></select>
    ${pmClients().length ? `<select class="sel" id="pm-f-kunde"><option value="alle">Alle Kunden</option>${pmClients().map((c) => `<option value="${c.id}" ${f.kunde == c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}<option value="none" ${f.kunde === 'none' ? 'selected' : ''}>Ohne Kunde</option></select>` : ''}
    <select class="sel" id="pm-f-proj"><option value="alle">Alle Projekte</option>${PM.projects.map((p) => `<option value="${p.id}" ${f.proj == p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}<option value="none" ${f.proj === 'none' ? 'selected' : ''}>Ohne Projekt</option></select>
    <span class="pm-note">Karte ziehen oder antippen, um den Status zu ändern. Erledigtes bleibt 14 Tage sichtbar.</span></div>
    <div class="board pm-board">${PM_STATUS.map(([s, n]) => { const col = list.filter((t) => t.status === s).sort(s === 'erledigt' ? (a, b) => String(b.done_at).localeCompare(String(a.done_at)) : pmSort); return `<div class="col" data-pmcol="${s}"><div class="col-head">${n}<span class="cnt">${col.length}</span></div>${col.map(pmCard).join('') || '<div class="pm-empty" style="padding:8px">–</div>'}</div>`; }).join('')}</div>`;
}
function pmVProj() {
  const stp = { aktiv: 'good', pausiert: 'warn', fertig: '' };
  return `<div class="client-grid">${PM.projects.slice().sort((a, b) => (a.status === 'fertig') - (b.status === 'fertig') || a.id - b.id).map((p) => {
    const ts = PM.tasks.filter((t) => t.project_id == p.id), op = ts.filter(pmOpen), dn = ts.length - op.length, c = p.client_id ? cl(p.client_id) : null, who = [...new Set(op.map((t) => t.assignee).filter(Boolean))];
    return `<div class="card pm-pcard" data-pma="proj-open" data-id="${p.id}"><div class="hd"><div style="min-width:0"><b>${esc(p.name)}</b><span>${c ? esc(c.name) : 'Intern'}${p.lead ? ' · ' + esc(pmName(p.lead)) : ''}</span></div><span class="pill ${stp[p.status]}">${p.status === 'aktiv' ? 'Aktiv' : p.status === 'pausiert' ? 'Pausiert' : 'Fertig'}</span></div>
      ${p.note ? `<div class="pm-note">${esc(p.note)}</div>` : ''}<div><div class="bar"><i style="width:${ts.length ? Math.round((dn / ts.length) * 100) : 0}%"></i></div></div>
      <div class="ft"><span><b style="color:var(--ink)">${op.length}</b> offen · ${dn} erledigt${p.due ? ' · bis ' + dDE(p.due) : ''}</span><span class="pm-avs">${who.slice(0, 4).map((u) => pmAv(u)).join('')}</span></div>
      <div style="display:flex;gap:8px"><button class="btn sm" data-pma="proj-edit" data-id="${p.id}">Bearbeiten</button><button class="btn sm" data-pma="new-task" data-proj="${p.id}">+ Aufgabe</button></div></div>`; }).join('')}
    <div class="card pm-pcard new" data-pma="new-proj">+ Neues Projekt</div></div>`;
}
function pmVReport() {
  const td = pmToday(), meId = pmMe(), day = PM.repDay || td; if (!PM.draft || PM.draft.day !== day || PM.draft.uid !== meId) PM.draft = pmDraft(day);
  const D = PM.draft, ex = pmMyReport(day), tot = D.items.reduce((a, x) => a + (+x.min || 0), 0), adm = pmAdmin(), cls = pmClients();
  const byC = new Map(); D.items.filter((x) => String(x.text || '').trim()).forEach((x) => { const id = pmItCliId(x) || 0; byC.set(id, (byC.get(id) || 0) + (+x.min || 0)); });
  const byCli = [...byC.entries()].some(([id]) => id) ? [...byC.entries()].sort((a, b) => b[1] - a[1]).map(([id, m]) => `<span><b>${id ? esc((cl(id) || {}).name || 'Kunde') : 'Ohne Kunde'}</b> ${pmDur(m)}</span>`).join('') : '';
  const days = [...Array(7)].map((_, i) => pmAdd(td, -i)).filter((d) => d === td || (pmDow(d) >= 1 && pmDow(d) <= 5) || pmMyReport(d));
  const have = new Set(D.items.map((x) => x.task_id).filter(Boolean)), chips = PM.tasks.filter((t) => t.assignee === meId && !have.has(t.id) && (t.status === 'arbeit' || t.status === 'pruefung' || (!pmOpen(t) && pmDay(t.done_at) === day))).slice(0, 8);
  const mon = pmAdd(day, -((pmDow(day) + 6) % 7)), week = [0, 1, 2, 3, 4].map((i) => pmAdd(mon, i)), team = pmTeam();
  const rows = adm ? team : team.filter((u) => u.uid === meId);
  return `<div class="pm-days">${days.map((d) => `<button data-pma="rep-day" data-day="${d}" class="${d === day ? 'active' : ''}">${d === td ? 'Heute' : pmShort(d)}${pmMyReport(d) ? ' <span class="ok">✓</span>' : ''}</button>`).join('')}</div>
  <div class="grid g-12"><div class="c-7"><div class="card"><div class="card-head"><div><h2>Tagesreport · ${pmLong(day)}</h2><div class="sub">${ex ? `Abgegeben ${pmWhen(ex.updated_at || ex.created_at)} – du kannst ihn jederzeit ergänzen.` : D.auto ? `Noch nicht abgegeben – ${D.auto} ${D.auto === 1 ? 'Zeile ist' : 'Zeilen sind'} aus deinem Verlauf vorbereitet. Zeiten prüfen, abgeben.` : 'Noch nicht abgegeben – was hast du heute erledigt und wie lange hat es ungefähr gedauert?'}</div></div><span class="pill ${ex ? 'good' : 'warn'}">${ex ? 'Abgegeben' : 'Offen'}</span></div>
    ${D.items.map((it, i) => `<div class="pm-rep"><input class="pm-in" id="pm-r-t${i}" data-pmrep="text" data-i="${i}" value="${esc(it.text)}" placeholder="Was hast du gemacht?">${cls.length ? `<select class="pm-in k" id="pm-r-k${i}" data-pmrep="kunde" data-i="${i}" title="Kunde"><option value="">Ohne Kunde</option>${cls.map((c) => `<option value="${c.id}" ${c.id == pmItCliId(it) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>` : ''}<select class="pm-in" id="pm-r-m${i}" data-pmrep="min" data-i="${i}">${[...new Set(PM_MIN.concat(+it.min || 30))].sort((a, b) => a - b).map((m) => `<option value="${m}" ${m === (+it.min || 30) ? 'selected' : ''}>${pmDur(m)}</option>`).join('')}</select><button class="pm-x" data-pma="rep-del" data-i="${i}" title="Zeile entfernen" type="button">×</button></div>`).join('')}
    <div class="pm-chips"><button data-pma="rep-row" type="button">+ Zeile</button>${chips.length ? '<span>aus deinen Aufgaben:</span>' + chips.map((t) => `<button type="button" data-pma="rep-add" data-id="${t.id}">+ ${esc(t.title)}</button>`).join('') : ''}${!ex ? '<button type="button" data-pma="rep-auto" title="Vorschlag neu aus dem Verlauf bauen">↻ Vorschlag neu</button>' : ''}</div>
    <div class="field"><label>Offen geblieben · Hinweise fürs Team ${typeof MIC !== 'undefined' ? MIC : ''}</label><textarea id="pm-r-note" data-pmrep="note" placeholder="z. B. Warte auf Fotos vom Kunden, morgen als Erstes …">${esc(D.note)}</textarea></div>
    <div class="pm-sum"><div class="tot num">${pmDur(tot)}<small>Gesamt für ${day === td ? 'heute' : dDE(day)}</small></div>${byCli ? `<div class="pm-bycli">${byCli}</div>` : ''}${ex ? `<button class="btn ghost" data-pma="rep-weg" data-id="${ex.id}">Report löschen</button>` : ''}<button class="btn primary" data-pma="rep-save">${ex ? 'Änderungen speichern' : 'Tagesreport abgeben'}</button></div></div></div>
  <div class="c-5"><div class="card"><div class="card-head"><div><h2>${adm ? 'Team · ' + (day === td ? 'heute' : dDE(day)) : 'Dein Report'}</h2><div class="sub">${adm ? 'Wer hat abgegeben, was wurde gemacht' : 'Die Zeiten sehen nur du und die Geschäftsführung.'}</div></div></div>
    ${rows.map((u) => { const r = pmMyReport(day, u.uid); return `<div class="row-list"><div class="row" style="border:0;padding:8px 0;align-items:flex-start">${pmAv(u.uid)}<div style="flex:1;min-width:0"><div class="t" style="font-size:13.5px">${esc(u.name)}</div>${r ? (r.items || []).map((x) => `<div class="pm-ritem"><span>${x.client_id && cl(x.client_id) ? `<i class="pm-cli">${esc(cl(x.client_id).name)}</i> · ` : ''}${esc(x.text)}</span><b>${pmDur(x.min)}</b></div>`).join('') + (r.note ? `<div class="pm-note" style="margin-top:4px">„${esc(r.note)}“</div>` : '') : '<div class="s">noch kein Report</div>'}</div><span class="pill ${r ? 'good' : ''}">${r ? pmDur(r.total_min) : 'offen'}</span></div></div>`; }).join('')}</div>
    <div class="card" style="margin-top:var(--gap)"><div class="card-head"><div><h2>Woche ab ${dDE(mon)}</h2><div class="sub">Stunden laut Tagesreport</div></div></div><table class="pm-week"><thead><tr><th></th>${week.map((d) => `<th>${['Mo', 'Di', 'Mi', 'Do', 'Fr'][week.indexOf(d)]}</th>`).join('')}<th>Σ</th></tr></thead><tbody>${rows.map((u) => { let s = 0; return `<tr><td>${esc(u.first)}</td>${week.map((d) => { const r = pmMyReport(d, u.uid); if (r) s += r.total_min; return `<td class="${r ? '' : 'z'}">${r ? pmHrs(r.total_min) : d < td ? '–' : ''}</td>`; }).join('')}<td class="t">${pmHrs(s)}</td></tr>`; }).join('')}</tbody></table></div>
    <div class="card" style="margin-top:var(--gap)"><div class="pm-note"><b>So läuft der Tagesreport:</b> Werktags um 16:30 erinnert dich das Cockpit. Alles, was du heute in Aufgaben abgehakt, kommentiert oder weitergeschoben hast, steht schon als Zeile da – du ergänzt nur die ungefähre Zeit.</div></div></div></div>`;
}
function pmVMeet() {
  const td = pmToday(), md = pmMeetDay(), prev = pmAdd(md, -7), dd = Math.round((new Date(md + 'T12:00') - new Date(td + 'T12:00')) / 864e5), adm = pmAdmin(), meId = pmMe();
  const open = PM.topics.filter((x) => !x.done), done = PM.topics.filter((x) => x.done && x.done_day === md), M = PM.meetings.find((m) => m.day === md), notes = PM.notes[md] != null ? PM.notes[md] : M ? M.notes : '';
  const soon = PM.tasks.filter((t) => pmOpen(t) && t.due && t.due <= pmAdd(td, 7)).sort(pmSort).slice(0, 8), past = PM.meetings.filter((m) => m.day < md && m.notes).sort((a, b) => b.day.localeCompare(a.day)).slice(0, 8);
  const topic = (x) => { const k = PM_KIND[x.kind] || PM_KIND.thema, t = x.task_id && pmTask(x.task_id); return `<div class="pm-topic ${x.done ? 'done' : ''}"><span class="pill ${k[1]}">${k[0]}</span><div class="mid"><div class="t">${esc(x.title)}</div><div class="s">von ${esc(pmName(x.author))} · ${dDE(pmDay(x.created_at))}${t ? ` · <a class="link" data-pmopen="${t.id}" style="font-size:12px">Aufgabe: ${esc(t.title)}</a>` : ''}</div></div>${x.done ? `<button class="btn sm ghost" data-pma="topic-undo" data-id="${x.id}">Zurück</button>` : `${t ? '' : `<button class="btn sm" data-pma="topic-task" data-id="${x.id}">→ Aufgabe</button>`}<button class="btn sm primary" data-pma="topic-done" data-id="${x.id}">✓ Besprochen</button>`}${x.author === meId || adm ? `<button class="btn sm ghost" data-pma="topic-edit" data-id="${x.id}">Ändern</button><button class="pm-x" data-pma="topic-del" data-id="${x.id}" title="Löschen">×</button>` : ''}</div>`; };
  return `<div class="pm-meet"><div><div class="k">WE-Update · jeden Mittwoch 10:30</div><h2>${pmLong(md)}</h2><p>Unser Team-Meeting: eigene Tasks und To-dos, kommende Themen und Entwicklungen. Die Agenda baut sich aus der Woche von selbst.</p></div><div class="cd"><b>${dd === 0 ? 'Heute' : dd === 1 ? 'Morgen' : 'in ' + dd + ' Tagen'}</b><span>10:30 Uhr · ${open.length} ${open.length === 1 ? 'Thema' : 'Themen'}</span></div></div>
  <div class="grid g-12"><div class="c-8">
    <div class="card"><div class="card-head"><div><h2>1 · Themen</h2><div class="sub">Jeder trägt unter der Woche ein, was besprochen werden soll.</div></div></div>
      <form class="pm-add" data-pmform="topic" style="margin:0 0 12px"><input id="pm-o-new" placeholder="Thema für das WE-Update …" value="${esc(PM.tmp.topic)}" autocomplete="off"><select id="pm-o-kind">${Object.entries(PM_KIND).map(([k, v]) => `<option value="${k}">${v[0]}</option>`).join('')}</select><button class="btn primary" type="submit">Hinzufügen</button></form>
      ${open.map(topic).join('') || '<div class="pm-empty">Noch keine Themen für dieses WE-Update.</div>'}${done.length ? `<div class="section-title">Besprochen</div>` + done.map(topic).join('') : ''}</div>
    <div class="section-title">2 · Stand pro Person · seit dem letzten WE-Update (${dDE(prev)})</div>
    <div class="pm-people">${pmTeam().map((u) => { const mine = PM.tasks.filter((t) => t.assignee === u.uid), dn = PM.tasks.filter((t) => !pmOpen(t) && (t.done_by === u.uid || (t.assignee === u.uid && !t.done_by)) && pmDay(t.done_at) >= prev), wip = mine.filter((t) => t.status === 'arbeit' || t.status === 'pruefung'), op = mine.filter((t) => t.status === 'offen'), late = mine.filter((t) => pmOpen(t) && t.due && t.due < td), min = PM.reports.filter((r) => r.user_id === u.uid && r.day >= prev).reduce((a, r) => a + r.total_min, 0), see = adm || u.uid === meId;
      const li = (t, ic) => `<div class="li" data-pmopen="${t.id}"><span>${ic}</span><i>${esc(t.title)}</i></div>`;
      return `<div class="pm-person"><div class="hd">${pmAv(u.uid)}<div><b>${esc(u.name)}</b><span>${esc((ROLES[u.role] || {}).name || '')}${see && min ? ' · ' + pmHrs(min) + ' laut Reports' : ''}</span></div></div><div class="nums"><div><span>Erledigt</span><b class="num">${dn.length}</b></div><div><span>In Arbeit</span><b class="num">${wip.length}</b></div><div><span>Offen</span><b class="num" ${late.length ? 'style="color:var(--rose)"' : ''}>${op.length}</b></div></div>
        ${dn.length ? '<div class="lbl">Erledigt</div>' + dn.slice(0, 5).map((t) => li(t, '✓')).join('') + (dn.length > 5 ? `<div class="pm-note">+ ${dn.length - 5} weitere</div>` : '') : ''}${wip.length ? '<div class="lbl">Läuft</div>' + wip.slice(0, 5).map((t) => li(t, '●')).join('') : ''}${late.length ? '<div class="lbl" style="color:var(--rose)">Überfällig</div>' + late.slice(0, 4).map((t) => li(t, '!')).join('') : ''}${!dn.length && !wip.length && !late.length ? '<div class="pm-note">Nichts erledigt oder in Arbeit.</div>' : ''}</div>`; }).join('')}</div>
    <div class="card" style="margin-top:var(--gap)"><div class="card-head"><div><h2>3 · Protokoll</h2><div class="sub">${M && M.notes ? `Zuletzt gespeichert ${pmWhen(M.updated_at)}${M.updated_by ? ' von ' + esc(pmName(M.updated_by)) : ''}` : 'Entscheidungen und nächste Schritte – für alle im Team sichtbar.'}</div></div></div>
      <div class="field"><label>Was wurde entschieden? ${typeof MIC !== 'undefined' ? MIC : ''}</label><textarea id="pm-m-notes" data-pmmeet="${md}" style="min-height:150px" placeholder="– Entscheidung …&#10;– Wer macht was bis wann …">${esc(notes)}</textarea></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn primary" data-pma="meet-save" data-day="${md}">Protokoll speichern</button><button class="btn" data-pma="new-task">+ Aufgabe aus dem Meeting</button></div></div>
  </div><div class="c-4">
    <div class="card"><div class="card-head"><div><h2>Fällig in den nächsten 7 Tagen</h2></div></div><div class="pm-list" style="background:transparent;padding:0">${soon.map((t) => pmRow(t, {})).join('') || '<div class="pm-empty">Nichts fällig.</div>'}</div></div>
    <div class="card" style="margin-top:var(--gap)"><div class="card-head"><h2>Frühere WE-Updates</h2></div>${past.map((m) => `<details style="margin-bottom:8px"><summary style="cursor:pointer;font-weight:600;font-size:13.5px">${pmLong(m.day)}</summary><div class="pm-note" style="white-space:pre-line;margin-top:6px">${esc(m.notes)}</div></details>`).join('') || '<div class="pm-empty" style="padding:0">Noch kein Protokoll.</div>'}</div>
  </div></div>`;
}
function pmActText(a) {
  const n = `<b>${esc(pmName(a.actor))}</b>`, T = a.title ? `„${esc(a.title)}“` : 'eine Aufgabe', d = a.data || {}, s = d.schritt ? `„${esc(d.schritt)}“` : '';
  switch (a.kind) {
    case 'erstellt': return `${n} hat ${T} angelegt${d.an && d.an !== a.actor ? ` und <b>${esc(pmName(d.an))}</b> zugewiesen` : ''}`;
    case 'zugewiesen': return d.an ? `${n} hat ${T} an <b>${esc(pmName(d.an))}</b> übergeben${d.von ? ` (vorher ${esc(pmName(d.von))})` : ''}` : `${n} hat bei ${T} die Zuständigkeit entfernt`;
    case 'status': return d.zu === 'erledigt' ? `${n} hat ${T} <b>erledigt</b>` : d.von === 'erledigt' ? `${n} hat ${T} wieder geöffnet` : `${n} hat ${T} auf <b>${PM_SN[d.zu] || esc(d.zu)}</b> gestellt`;
    case 'faellig': return `${n} hat den Termin von ${T} ${d.zu ? 'auf ' + dDE(d.zu) + ' gesetzt' : 'entfernt'}`;
    case 'umbenannt': return `${n} hat „${esc(d.von)}“ umbenannt in ${T}`;
    case 'projekt': return `${n} hat ${T} ${d.zu ? (pmProj(d.zu) ? 'ins Projekt „' + esc(pmProj(d.zu).name) + '“ verschoben' : 'in ein anderes Projekt verschoben') : 'aus dem Projekt genommen'}`;
    case 'kunde': return d.zu ? `${n} hat ${T} dem Kunden <b>${esc((cl(d.zu) || {}).name || d.name || 'Kunde')}</b> zugeteilt` : `${n} hat bei ${T} den Kunden entfernt`;
    case 'prio': return `${n} hat die Priorität von ${T} auf <b>${PM_PN[d.zu] || esc(d.zu)}</b> gesetzt`;
    case 'beschreibung': return `${n} hat die Beschreibung von ${T} geändert`;
    case 'schritt_neu': return `${n} hat bei ${T} den Schritt ${s} angelegt${d.an ? ` für <b>${esc(pmName(d.an))}</b>` : ''}`;
    case 'schritt_erledigt': return `${n} hat bei ${T} den Schritt ${s} <b>erledigt</b>`;
    case 'schritt_offen': return `${n} hat bei ${T} den Schritt ${s} wieder geöffnet`;
    case 'schritt_zugewiesen': return `${n} hat bei ${T} den Schritt ${s} ${d.an ? 'an <b>' + esc(pmName(d.an)) + '</b> gegeben' : 'freigegeben'}`;
    case 'schritt_umbenannt': return `${n} hat bei ${T} einen Schritt umbenannt in ${s}`;
    case 'schritt_geloescht': return `${n} hat bei ${T} den Schritt ${s} gelöscht`;
    case 'kommentar': return `${n} zu ${T}: „${esc(d.text || '')}“`;
    case 'geloescht': return `${n} hat ${T} gelöscht`;
    case 'tagesreport': return `${n} hat den Tagesreport${d.tag ? ' für ' + dDE(d.tag) : ''} abgegeben`;
    default: return `${n} · ${esc(a.kind)} ${T}`;
  }
}
const pmActRow = (a, link) => `<div class="a" ${link && a.task_id && pmTask(a.task_id) ? `data-pmopen="${a.task_id}"` : ''}>${pmAv(a.actor)}<div class="tx">${pmActText(a)}</div><span class="w">${link ? pmClock(a.created_at) : pmWhen(a.created_at)}</span></div>`;
function pmVFeed() {
  const f = PM.f.act, list = PM.activity.filter((a) => f === 'alle' || a.actor === f).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)) || b.id - a.id).slice(0, 200), td = pmToday();
  let out = '', last = '';
  list.forEach((a) => { const d = pmDay(a.created_at); if (d !== last) { out += `${last ? '</div>' : ''}<div class="section-title">${d === td ? 'Heute' : d === pmAdd(td, -1) ? 'Gestern' : pmLong(d)}</div><div class="pm-feed pm-act">`; last = d; } out += pmActRow(a, true); });
  return `<div class="pm-filter"><select class="sel" id="pm-f-act"><option value="alle">Alle Personen</option>${pmTeam().map((u) => `<option value="${esc(u.uid)}" ${f === u.uid ? 'selected' : ''}>${esc(u.first)}</option>`).join('')}</select><span class="pm-note">Wird automatisch mitgeschrieben und kann von niemandem geändert werden.</span></div>${out ? out + '</div>' : '<div class="card pm-empty">Noch kein Verlauf – sobald jemand eine Aufgabe anlegt, abhakt oder übergibt, steht es hier.</div>'}`;
}

// ---------- Aufgabe (Drawer) ----------
async function pmOpenTask(id) {
  if (!pmTask(id)) return; PM.cur = id; PM.tmp.step = PM.tmp.cmt = ''; pmDrawer(); $('#scrim').classList.add('open'); $('#drawer').classList.add('open');
  if (pmLive()) { const [a, b, c] = await Promise.all([sb.from('pm_steps').select('*').eq('task_id', id), sb.from('pm_comments').select('*').eq('task_id', id), sb.from('pm_activity').select('*').eq('task_id', id).order('id', { ascending: false }).limit(100)]); let ch = 0; [['steps', a], ['comments', b], ['activity', c]].forEach(([k, r]) => (r.data || []).forEach((row) => { if (!PM[k].some((x) => x.id == row.id)) ch++; pmPut(k, row); })); if (ch && PM.cur === id && $('#pm-task')) pmRefresh(); }
}
function pmDrawer() {
  const t = pmTask(PM.cur); if (!t) { if ($('#pm-task')) { $('#dr-body').innerHTML = ''; $('#dr-foot').innerHTML = ''; PM.cur = null; close(); } return; }
  const meId = pmMe(), st = pmStepsOf(t.id), cm = pmCmtsOf(t.id), acts = PM.activity.filter((a) => a.task_id == t.id).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)) || b.id - a.id), idx = PM_STATUS.findIndex((s) => s[0] === t.status), mine = t.assignee === meId;
  $('#dr-title').textContent = 'Aufgabe'; $('#dr-sub').textContent = `Angelegt von ${pmName(t.created_by)} · ${pmWhen(t.created_at)}${t.done_at ? ' · erledigt ' + pmWhen(t.done_at) + ' von ' + pmName(t.done_by) : ''}`;
  $('#dr-body').innerHTML = `<div id="pm-task" data-id="${t.id}">
    <div class="steps pm-statbar">${PM_STATUS.map((s, i) => `<div class="${i < idx ? 'done' : i === idx ? 'cur' : ''}" data-pma="status" data-v="${s[0]}" title="Status setzen">${s[1]}</div>`).join('')}</div>
    <input class="pm-title" id="pm-t-title" value="${esc(t.title)}" maxlength="300">
    <div class="ball ${mine && pmOpen(t) ? 'me' : ''}"><span>Am Ball</span><b>${pmOpen(t) ? esc(pmName(t.assignee)) : '✓ Erledigt'}</b><i>${pmOpen(t) ? (t.assignee ? (mine ? 'das liegt bei dir' : 'vergeben von ' + esc(pmName(t.created_by))) : 'noch niemandem zugewiesen') : 'von ' + esc(pmName(t.done_by))}</i></div>
    <div class="f-row"><div class="field"><label>Zuständig</label>${pmWho(t.assignee, 'pm-t-who', 'Niemand')}</div><div class="field"><label>Fällig am</label><input type="date" id="pm-t-due" value="${esc(t.due || '')}"></div></div>
    <div class="f-row"><div class="field"><label>Projekt</label>${pmProjSel(t.project_id, 'pm-t-proj')}</div><div class="field"><label>Priorität</label><select id="pm-t-prio">${PM_PRIO.map((p) => `<option value="${p[0]}" ${t.prio === p[0] ? 'selected' : ''}>${p[1]}</option>`).join('')}</select></div></div>
    <div class="f-row"><div class="field"><label>Geschätzter Aufwand</label><select id="pm-t-est"><option value="">–</option>${[...new Set(PM_MIN.concat(t.est_min || 30))].sort((a, b) => a - b).map((m) => `<option value="${m}" ${t.est_min === m ? 'selected' : ''}>${pmDur(m)}</option>`).join('')}</select></div><div class="field"><label>Kunde</label>${pmCliSel(t.client_id, 'pm-t-kunde', !t.client_id && pmCli(t) ? 'Wie Projekt: ' + esc(pmCli(t).name) : 'Ohne Kunde')}</div></div>
    <div class="field"><label>Beschreibung</label><textarea id="pm-t-note" placeholder="Worum geht es? Links, Vorgaben, Ziel …">${esc(t.note || '')}</textarea></div>
    <div class="section-title">Arbeitsschritte${st.length ? ` · ${st.filter((s) => s.done).length} von ${st.length} erledigt` : ''}</div>
    ${st.map((s) => `<div class="pm-step ${s.done ? 'done' : ''}"><button class="pm-check sm ${s.done ? 'on' : ''}" data-pma="step-toggle" data-id="${s.id}" title="${s.done ? 'Wieder öffnen' : 'Erledigt'}"></button><input id="pm-st-${s.id}" data-pmstep="${s.id}" value="${esc(s.title)}" maxlength="300">${s.done ? `<span class="by" title="${esc(pmWhen(s.done_at))}">✓ ${esc(pmName(s.done_by))} · ${esc(pmWhen(s.done_at))}</span>` : `<select id="pm-sw-${s.id}" data-pmstepwho="${s.id}"><option value="">offen</option>${pmTeam().map((u) => `<option value="${esc(u.uid)}" ${u.uid === s.assignee ? 'selected' : ''}>${esc(u.first)}</option>`).join('')}</select>`}<button class="pm-x" data-pma="step-del" data-id="${s.id}" title="Schritt löschen">×</button></div>`).join('')}
    <form class="pm-add" data-pmform="step"><input id="pm-s-new" placeholder="Arbeitsschritt hinzufügen …" value="${esc(PM.tmp.step)}" autocomplete="off"><select id="pm-s-who"><option value="">offen</option>${pmTeam().map((u) => `<option value="${esc(u.uid)}" ${u.uid === (t.assignee || meId) ? 'selected' : ''}>${esc(u.first)}</option>`).join('')}</select><button class="btn" type="submit">+</button></form>
    <div class="section-title">Kommentare${cm.length ? ' · ' + cm.length : ''}</div>
    <div class="cmts">${cm.map((c) => `<div class="cmt ${c.author === meId ? 'ai' : ''}">${pmAv(c.author)}<div><b>${esc(pmName(c.author))}<small>${esc(pmWhen(c.created_at))}</small></b><span style="white-space:pre-line;overflow-wrap:anywhere">${esc(c.body)}</span></div></div>`).join('') || '<div style="color:var(--faint);font-size:13px">Noch keine Kommentare.</div>'}</div>
    <form class="cmt-in" data-pmform="cmt"><input id="pm-c-new" placeholder="Nachricht ans Team …" value="${esc(PM.tmp.cmt)}" autocomplete="off"><button class="btn primary" type="submit">Senden</button></form>
    <div class="section-title">Verlauf · wer hat was gemacht</div>
    <div class="pm-act">${acts.map((a) => pmActRow(a)).join('') || '<div style="color:var(--faint);font-size:13px">Noch kein Verlauf.</div>'}</div></div>`;
  $('#dr-foot').innerHTML = `${pmOpen(t) ? `<button class="btn primary" data-pma="status" data-v="erledigt">✓ Erledigt</button>${t.status === 'offen' ? '<button class="btn" data-pma="status" data-v="arbeit">Ich fange an</button>' : ''}` : '<button class="btn" data-pma="status" data-v="offen">Wieder öffnen</button>'}<button class="btn" data-pma="handoff">Übergeben …</button>${pmAdmin() || t.created_by === meId || t.assignee === meId ? '<button class="btn ghost danger" data-pma="task-del" style="margin-left:auto">Löschen</button>' : ''}`;
}

// ---------- Dialoge ----------
function pmModal(html) { let m = $('#m-pm'); if (!m) { m = document.createElement('div'); m.className = 'modal'; m.id = 'm-pm'; m.innerHTML = '<div class="box" id="m-pm-box"></div>'; document.body.appendChild(m); } $('#m-pm-box').innerHTML = html; m.classList.add('open'); $('#scrim').classList.add('open'); const f = m.querySelector('input,select,textarea'); if (f) setTimeout(() => f.focus(), 30); }
function pmModalClose() { const m = $('#m-pm'); if (m) m.classList.remove('open'); if (!$('#drawer').classList.contains('open')) $('#scrim').classList.remove('open'); }
function pmNewTask(o) {
  o = o || {};
  pmModal(`<h2>Neue Aufgabe</h2><form data-pmform="task" data-topic="${o.topic || ''}">
    <div class="field"><label>Was ist zu tun?</label><input id="pm-n-title" value="${esc(o.title || '')}" maxlength="300" placeholder="z. B. Reel-Cover für Jänner gestalten" required></div>
    <div class="f-row"><div class="field"><label>Zuständig</label>${pmWho(o.who || pmMe(), 'pm-n-who', 'Niemand')}</div><div class="field"><label>Fällig am</label><input type="date" id="pm-n-due"></div></div>
    <div class="f-row"><div class="field"><label>Kunde</label>${pmCliSel(o.kunde || (PM.f.kunde !== 'alle' && PM.f.kunde !== 'none' ? PM.f.kunde : ''), 'pm-n-kunde')}</div><div class="field"><label>Projekt</label>${pmProjSel(o.proj || (PM.f.proj !== 'alle' && PM.f.proj !== 'none' ? PM.f.proj : ''), 'pm-n-proj')}</div></div>
    <div class="f-row"><div class="field"><label>Priorität</label><select id="pm-n-prio">${PM_PRIO.map((p) => `<option value="${p[0]}" ${p[0] === 'normal' ? 'selected' : ''}>${p[1]}</option>`).join('')}</select></div><div></div></div>
    <div class="field"><label>Beschreibung</label><textarea id="pm-n-note" placeholder="Worum geht es? Links, Vorgaben, Ziel …">${esc(o.note || '')}</textarea></div>
    <div class="field"><label>Arbeitsschritte (eine Zeile pro Schritt, optional)</label><textarea id="pm-n-steps" placeholder="Briefing lesen&#10;Entwurf bauen&#10;Intern prüfen"></textarea></div>
    <div class="mf"><button class="btn ghost" type="button" data-pma="modal-close">Abbrechen</button><button class="btn primary" type="submit">Aufgabe anlegen</button></div></form>`);
}
function pmProjForm(p) {
  p = p || {};
  pmModal(`<h2>${p.id ? 'Projekt bearbeiten' : 'Neues Projekt'}</h2><form data-pmform="proj" data-id="${p.id || ''}">
    <div class="field"><label>Name</label><input id="pm-p-name" value="${esc(p.name || '')}" maxlength="160" placeholder="z. B. Website-Relaunch, Jänner-Kampagne …" required></div>
    <div class="f-row"><div class="field"><label>Kunde</label><select id="pm-p-client"><option value="">Intern (kein Kunde)</option>${allClients().map((c) => `<option value="${c.id}" ${c.id == p.client_id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div><div class="field"><label>Verantwortlich</label>${pmWho(p.id ? p.lead : pmMe(), 'pm-p-lead', 'Niemand')}</div></div>
    <div class="f-row"><div class="field"><label>Fertig bis</label><input type="date" id="pm-p-due" value="${esc(p.due || '')}"></div><div class="field"><label>Status</label><select id="pm-p-status">${[['aktiv', 'Aktiv'], ['pausiert', 'Pausiert'], ['fertig', 'Fertig']].map((s) => `<option value="${s[0]}" ${s[0] === (p.status || 'aktiv') ? 'selected' : ''}>${s[1]}</option>`).join('')}</select></div></div>
    <div class="field"><label>Kurzbeschreibung</label><textarea id="pm-p-note">${esc(p.note || '')}</textarea></div>
    <div class="mf">${p.id && (pmAdmin() || p.created_by === pmMe() || p.lead === pmMe()) ? '<button class="btn ghost danger" type="button" data-pma="proj-del" data-id="' + p.id + '" style="margin-right:auto">Projekt löschen</button>' : ''}<button class="btn ghost" type="button" data-pma="modal-close">Abbrechen</button><button class="btn primary" type="submit">${p.id ? 'Speichern' : 'Projekt anlegen'}</button></div></form>`);
}
function pmHandoff(t) {
  pmModal(`<h2>Aufgabe übergeben</h2><p class="pm-note" style="margin:-8px 0 14px">„${esc(t.title)}“ – die Übergabe steht danach im Verlauf, deine Nachricht als Kommentar.</p><form data-pmform="handoff" data-id="${t.id}">
    <div class="field"><label>An wen?</label>${pmWho(pmTeam().map((u) => u.uid).find((u) => u !== t.assignee) || '', 'pm-h-who')}</div>
    <div class="field"><label>Nachricht dazu</label><textarea id="pm-h-note" placeholder="Was ist erledigt, was fehlt noch?"></textarea></div>
    <div class="mf"><button class="btn ghost" type="button" data-pma="modal-close">Abbrechen</button><button class="btn primary" type="submit">Übergeben</button></div></form>`);
}

// ---------- Aktionen ----------
const pmVal = (id) => { const e = document.getElementById(id); return e ? e.value : ''; };
async function pmSetStatus(id, v) { const t = pmTask(id); if (!t || t.status === v) return; await pmUpd('tasks', id, { status: v }); if (v === 'erledigt') toast('Erledigt ✓ – steht im Verlauf' + (pmMyReport(pmToday()) ? '' : ' und im Vorschlag für deinen Tagesreport')); pmRefresh(); }
document.addEventListener('click', async (e) => {
  const go = e.target.closest('[data-go^="projekte:"]'); if (go) { e.stopPropagation(); PM.tab = go.dataset.go.split(':')[1]; if (location.hash === '#projekte') rProjekte(); else location.hash = 'projekte'; return; }
  const dn = e.target.closest('[data-pmdone]'); if (dn) { e.stopPropagation(); const t = pmTask(dn.dataset.pmdone); if (t) pmSetStatus(t.id, pmOpen(t) ? 'erledigt' : 'offen'); return; }
  const A = e.target.closest('[data-pma]');
  if (A) {
    e.stopPropagation(); const a = A.dataset.pma, id = A.dataset.id, D = PM.draft, t = pmTask(PM.cur);
    if (a === 'new-task') pmNewTask({ proj: A.dataset.proj });
    else if (a === 'new-proj') pmProjForm();
    else if (a === 'proj-edit') pmProjForm(pmProj(id));
    else if (a === 'proj-open') { PM.f.proj = +id; PM.f.who = 'alle'; PM.tab = 'board'; pmRefresh(); }
    else if (a === 'proj-del') { if (confirm('Projekt löschen? Die Aufgaben bleiben erhalten, stehen danach aber ohne Projekt da.')) { if (await pmDel('projects', id)) { PM.tasks.forEach((x) => { if (x.project_id == id) x.project_id = null; }); if (!pmLive()) save(); pmModalClose(); pmRefresh(); toast('Projekt gelöscht'); } } }
    else if (a === 'modal-close') pmModalClose();
    else if (a === 'reload') { PM.err = null; pmBody(); await pmLoad(true); pmRefresh(); }
    else if (a === 'status' && t) pmSetStatus(t.id, A.dataset.v);
    else if (a === 'handoff' && t) pmHandoff(t);
    else if (a === 'task-del' && t) { if (confirm(`„${t.title}“ löschen? Schritte und Kommentare gehen mit, der Verlauf vermerkt die Löschung.`)) { if (await pmDel('tasks', t.id)) { PM.cur = null; close(); pmRefresh(); toast('Aufgabe gelöscht'); } } }
    else if (a === 'step-toggle') { const s = PM.steps.find((x) => x.id == id); if (s) { await pmUpd('steps', id, { done: !s.done }); pmRefresh(); } }
    else if (a === 'step-del') { await pmDel('steps', id); pmRefresh(); }
    else if (a === 'rep-weg') { if (confirm('Deinen Tagesreport für diesen Tag löschen?') && await pmDel('reports', id)) { PM.draft = null; pmRefresh(); toast('Tagesreport gelöscht'); } }
    else if (a === 'rep-day') { PM.repDay = A.dataset.day; PM.draft = null; pmRefresh(); }
    else if (a === 'rep-row' && D) { D.edited = true; D.items.push({ text: '', min: 30 }); pmBody(); const n = document.getElementById('pm-r-t' + (D.items.length - 1)); if (n) n.focus(); }
    else if (a === 'rep-del' && D) { D.edited = true; D.items.splice(+A.dataset.i, 1); if (!D.items.length) D.items.push({ text: '', min: 30 }); pmBody(); }
    else if (a === 'rep-add' && D) { const x = pmTask(id); if (x) { D.edited = true; if (D.items.length === 1 && !D.items[0].text) D.items.pop(); D.items.push({ task_id: x.id, text: x.title + (pmOpen(x) ? ' – weitergearbeitet' : ' – erledigt'), min: x.est_min && !pmOpen(x) ? Math.min(480, x.est_min) : 30 }); pmBody(); } }
    else if (a === 'rep-auto') { PM.draft = null; pmBody(); toast('Vorschlag neu aus deinem Verlauf gebaut'); }
    else if (a === 'rep-save' && D) { D.note = pmVal('pm-r-note'); if (!D.items.some((x) => String(x.text || '').trim())) { toast('Bitte mindestens eine Zeile eintragen'); const n = document.getElementById('pm-r-t0'); if (n) n.focus(); return; } A.disabled = true; const r = await pmSaveReport(D.day, D.items, D.note); if (r) { PM.draft = null; pmNudgeHide(); toast(`Tagesreport gespeichert · ${pmDur(r.total_min)} ✓`, 3500); } pmRefresh(); }
    else if (a === 'meet-save') { const d = A.dataset.day, v = pmVal('pm-m-notes'); if (await pmSaveMeeting(d, v)) { delete PM.notes[d]; toast('Protokoll gespeichert ✓'); } pmRefresh(); }
    else if (a === 'topic-done') { await pmUpd('topics', id, { done: true, done_day: pmMeetDay() }); if (!pmLive()) save(); pmRefresh(); }
    else if (a === 'topic-undo') { await pmUpd('topics', id, { done: false, done_day: null }); pmRefresh(); }
    else if (a === 'topic-edit') { const x = PM.topics.find((y) => y.id == id), v = x && prompt('Thema ändern', x.title); if (v && v.trim() && v.trim() !== x.title) { await pmUpd('topics', id, { title: v.trim().slice(0, 300) }); if (!pmLive()) save(); pmRefresh(); } }
    else if (a === 'topic-del') { if (confirm('Thema löschen?')) { await pmDel('topics', id); pmRefresh(); } }
    else if (a === 'topic-task') { const x = PM.topics.find((y) => y.id == id); if (x) pmNewTask({ title: x.title, note: x.note, topic: x.id }); }
    else if (a === 'nudge-go') { PM.tab = A.dataset.tab; pmNudgeHide(true); if (location.hash === '#projekte') rProjekte(); else location.hash = 'projekte'; }
    else if (a === 'nudge-later') pmNudgeHide(true);
    return;
  }
  const tb = e.target.closest('[data-pmt]'); if (tb) { PM.tab = tb.dataset.pmt; pmRefresh(); if (PM.tab === 'verlauf' || PM.tab === 'report') pmFresh(); return; }
  const op = e.target.closest('[data-pmopen]'); if (op && !e.target.closest('button,select,input')) { e.stopPropagation(); pmOpenTask(+op.dataset.pmopen); }
}, true);
document.addEventListener('submit', async (e) => {
  const f = e.target.closest('[data-pmform]'); if (!f) return; e.preventDefault(); const k = f.dataset.pmform;
  if (k === 'quick') { const title = pmVal('pm-q-title').trim(); if (!title) { $('#pm-q-title').focus(); return; } const who = pmVal('pm-q-who') || null; const t = await pmIns('tasks', { title, assignee: who, due: pmVal('pm-q-due') || null, project_id: +pmVal('pm-q-proj') || null, client_id: +pmVal('pm-q-kunde') || null }); if (t) { PM.qa.title = ''; $('#pm-q-title').value = ''; toast(who && who !== pmMe() ? `An ${pmName(who)} übergeben ✓` : 'Aufgabe angelegt ✓'); } pmRefresh(); }
  else if (k === 'task') { const title = pmVal('pm-n-title').trim(); if (!title) return; const who = pmVal('pm-n-who') || null, steps = pmVal('pm-n-steps').split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 30);
    const t = await pmIns('tasks', { title, assignee: who, due: pmVal('pm-n-due') || null, project_id: +pmVal('pm-n-proj') || null, client_id: +pmVal('pm-n-kunde') || null, prio: pmVal('pm-n-prio') || 'normal', note: pmVal('pm-n-note').trim() }); if (!t) return;
    for (let i = 0; i < steps.length; i++) await pmIns('steps', { task_id: t.id, title: steps[i].slice(0, 300), assignee: who, pos: i });
    if (f.dataset.topic) await pmUpd('topics', f.dataset.topic, { task_id: t.id });
    pmModalClose(); pmRefresh(); toast(who && who !== pmMe() ? `Aufgabe an ${pmName(who)} übergeben ✓` : 'Aufgabe angelegt ✓'); }
  else if (k === 'proj') { const name = pmVal('pm-p-name').trim(); if (!name) return; const row = { name, client_id: +pmVal('pm-p-client') || null, lead: pmVal('pm-p-lead') || null, due: pmVal('pm-p-due') || null, status: pmVal('pm-p-status') || 'aktiv', note: pmVal('pm-p-note').trim() };
    const r = f.dataset.id ? await pmUpd('projects', f.dataset.id, row) : await pmIns('projects', row); if (r) { pmModalClose(); if (!f.dataset.id) PM.tab = 'projekte'; pmRefresh(); toast(f.dataset.id ? 'Projekt gespeichert' : 'Projekt angelegt ✓'); } }
  else if (k === 'handoff') { const t = pmTask(f.dataset.id), who = pmVal('pm-h-who'), note = pmVal('pm-h-note').trim(); if (!t || !who) return; if (who === t.assignee) { toast('Die Aufgabe liegt schon bei ' + pmName(who)); return; }
    const r = await pmUpd('tasks', t.id, { assignee: who, status: t.status === 'erledigt' ? 'offen' : t.status }); if (r && note) await pmIns('comments', { task_id: t.id, body: `Übergabe an ${pmName(who)}: ${note}`.slice(0, 4000) }); pmModalClose(); pmRefresh(); if (r) toast(`An ${pmName(who)} übergeben ✓`); }
  else if (k === 'step') { const t = pmTask(PM.cur), title = pmVal('pm-s-new').trim(); if (!t || !title) return; PM.tmp.step = ''; $('#pm-s-new').value = ''; await pmIns('steps', { task_id: t.id, title: title.slice(0, 300), assignee: pmVal('pm-s-who') || null, pos: pmStepsOf(t.id).length }); pmRefresh(); }
  else if (k === 'cmt') { const t = pmTask(PM.cur), body = pmVal('pm-c-new').trim(); if (!t || !body) return; PM.tmp.cmt = ''; $('#pm-c-new').value = ''; await pmIns('comments', { task_id: t.id, body: body.slice(0, 4000) }); pmRefresh(); }
  else if (k === 'topic') { const title = pmVal('pm-o-new').trim(); if (!title) return; PM.tmp.topic = ''; $('#pm-o-new').value = ''; await pmIns('topics', { title: title.slice(0, 300), kind: pmVal('pm-o-kind') || 'thema' }); pmRefresh(); }
});
document.addEventListener('input', (e) => {
  const el = e.target; if (!el || !el.id || !el.id.startsWith('pm-')) return;
  if (el.dataset.pmrep && PM.draft) { PM.draft.edited = true; if (el.dataset.pmrep === 'note') PM.draft.note = el.value; else { const it = PM.draft.items[+el.dataset.i]; if (it) { if (el.dataset.pmrep === 'text') it.text = el.value; else if (el.dataset.pmrep === 'min') it.min = +el.value; } } }
  else if (el.id === 'pm-q-title') PM.qa.title = el.value; else if (el.id === 'pm-s-new') PM.tmp.step = el.value; else if (el.id === 'pm-c-new') PM.tmp.cmt = el.value; else if (el.id === 'pm-o-new') PM.tmp.topic = el.value;
  else if (el.dataset.pmmeet) PM.notes[el.dataset.pmmeet] = el.value;
});
document.addEventListener('change', async (e) => {
  const el = e.target; if (!el || !el.id || !el.id.startsWith('pm-')) return; const id = el.id, t = pmTask(PM.cur);
  if (el.dataset.pmrep === 'kunde' && PM.draft) { PM.draft.edited = true; const it = PM.draft.items[+el.dataset.i]; if (it) it.client_id = +el.value || null; pmBody(); const n = document.getElementById(id); if (n) n.focus(); return; }
  if (el.dataset.pmrep === 'min' && PM.draft) { PM.draft.edited = true; const it = PM.draft.items[+el.dataset.i]; if (it) it.min = +el.value; pmBody(); const n = document.getElementById(id); if (n) n.focus(); return; }
  if (id === 'pm-q-who') PM.qa.who = el.value; else if (id === 'pm-q-due') PM.qa.due = el.value; else if (id === 'pm-q-proj') PM.qa.proj = el.value; else if (id === 'pm-q-kunde') PM.qa.kunde = el.value;
  else if (id === 'pm-f-who') { PM.f.who = el.value; pmRefresh(); } else if (id === 'pm-f-proj') { PM.f.proj = el.value === 'alle' || el.value === 'none' ? el.value : +el.value; pmRefresh(); } else if (id === 'pm-f-kunde') { PM.f.kunde = el.value === 'alle' || el.value === 'none' ? el.value : +el.value; pmRefresh(); } else if (id === 'pm-f-act') { PM.f.act = el.value; pmRefresh(); }
  else if (t && id === 'pm-t-title') { const v = el.value.trim(); if (!v) { el.value = t.title; return; } if (v !== t.title) { await pmUpd('tasks', t.id, { title: v }); pmRefresh(); } }
  else if (t && id === 'pm-t-who') { await pmUpd('tasks', t.id, { assignee: el.value || null }); pmRefresh(); if (el.value && el.value !== pmMe()) toast(`An ${pmName(el.value)} übergeben ✓`); }
  else if (t && id === 'pm-t-due') { await pmUpd('tasks', t.id, { due: el.value || null }); pmRefresh(); }
  else if (t && id === 'pm-t-proj') { await pmUpd('tasks', t.id, { project_id: +el.value || null }); pmRefresh(); }
  else if (t && id === 'pm-t-kunde') { await pmUpd('tasks', t.id, { client_id: +el.value || null }); pmRefresh(); }
  else if (t && id === 'pm-t-prio') { await pmUpd('tasks', t.id, { prio: el.value }); pmRefresh(); }
  else if (t && id === 'pm-t-est') { await pmUpd('tasks', t.id, { est_min: +el.value || null }); pmRefresh(); }
  else if (t && id === 'pm-t-note') { if (el.value !== (t.note || '')) { await pmUpd('tasks', t.id, { note: el.value }); pmRefresh(); } }
  else if (el.dataset.pmstep) { const s = PM.steps.find((x) => x.id == el.dataset.pmstep), v = el.value.trim(); if (s && v && v !== s.title) { await pmUpd('steps', s.id, { title: v.slice(0, 300) }); pmRefresh(); } else if (s && !v) el.value = s.title; }
  else if (el.dataset.pmstepwho) { await pmUpd('steps', el.dataset.pmstepwho, { assignee: el.value || null }); pmRefresh(); }
});
// Board: Karte in eine andere Spalte ziehen
document.addEventListener('dragstart', (e) => { const c = e.target.closest && e.target.closest('[data-pmdrag]'); if (!c) return; e.dataTransfer.setData('text/plain', c.dataset.pmdrag); e.dataTransfer.effectAllowed = 'move'; PM.drag = c.dataset.pmdrag; setTimeout(() => c.classList.add('drag'), 0); });
document.addEventListener('dragend', () => { PM.drag = null; document.querySelectorAll('.pm-card.drag,.pm-board .col.over').forEach((x) => x.classList.remove('drag', 'over')); });
document.addEventListener('dragover', (e) => { if (!PM.drag) return; const c = e.target.closest && e.target.closest('[data-pmcol]'); if (!c) return; e.preventDefault(); document.querySelectorAll('.pm-board .col.over').forEach((x) => x !== c && x.classList.remove('over')); c.classList.add('over'); });
document.addEventListener('drop', (e) => { if (!PM.drag) return; const c = e.target.closest && e.target.closest('[data-pmcol]'); if (!c) return; e.preventDefault(); const id = PM.drag; PM.drag = null; pmSetStatus(+id, c.dataset.pmcol); });

// ---------- Erinnerungen: Tagesreport 16:30 · WE-Update Mittwoch 10:30 ----------
function pmSnooze(key, set) { try { const o = JSON.parse(localStorage.getItem('wm-pm-nudge') || '{}'); if (set) { o[key] = Date.now() + 30 * 60e3; localStorage.setItem('wm-pm-nudge', JSON.stringify(o)); } return (o[key] || 0) > Date.now(); } catch (e) { return false; } }
function pmNudgeHide(later) { const n = $('#pm-nudge'); if (!n) return; if (later) pmSnooze(n.dataset.key, true); n.remove(); }
function pmNudge(key, k, title, text, tab, btn) {
  const cur = $('#pm-nudge'); if (cur) { if (cur.dataset.key === key) return; cur.remove(); } if (pmSnooze(key)) return;
  const n = document.createElement('div'); n.className = 'pm-nudge'; n.id = 'pm-nudge'; n.dataset.key = key;
  n.innerHTML = `<div class="k">${k}</div><b>${title}</b><p>${text}</p><div class="acts"><button class="btn primary sm" data-pma="nudge-go" data-tab="${tab}">${btn}</button><button class="btn sm" data-pma="nudge-later">Später</button></div>`;
  document.body.appendChild(n);
}
function pmTick() {
  if (!S || !S.role || !PM.ready || $('#app').hidden || !pmHas()) { pmNudgeHide(); return; }
  pmBadge(); const td = pmToday(), dow = pmDow(td), hm = pmHM(), on = location.hash === '#projekte';
  if (on && $('#pm-kpis')) pmHead();
  if (dow >= 1 && dow <= 5 && hm >= PM_REPORT && !pmMyReport(td)) { if (on && PM.tab === 'report') pmNudgeHide(); else { const n = pmSuggest(td).length; pmNudge('rep-' + td, 'Tagesreport · 16:30', 'Zeit für deinen Tagesreport', n ? `${n} ${n === 1 ? 'Zeile ist' : 'Zeilen sind'} aus deinem heutigen Verlauf schon vorbereitet – Zeiten prüfen und abgeben.` : 'Was hast du heute erledigt und wie lange hat es ungefähr gedauert? Dauert eine Minute.', 'report', 'Jetzt ausfüllen'); } }
  else if (dow === PM_MEET.dow && hm >= PM_MEET.min - 20 && hm < PM_MEET.min + 10) { if (on && PM.tab === 'weupdate') pmNudgeHide(); else { const n = PM.topics.filter((x) => !x.done).length; pmNudge('meet-' + td, 'WE-Update · Mittwoch 10:30', hm < PM_MEET.min ? `WE-Update in ${PM_MEET.min - hm} Minuten` : 'Das WE-Update läuft', `${n} ${n === 1 ? 'Thema steht' : 'Themen stehen'} auf der Agenda, dazu der Stand jeder Person seit letzter Woche.`, 'weupdate', 'Agenda öffnen'); } }
  else { const n = $('#pm-nudge'); if (n && (n.dataset.key.startsWith('meet-') || pmMyReport(td))) n.remove(); }
}
// Startseite: „Was heute ansteht“
function pmHomeItems() {
  if (!PM.ready || !pmHas()) return [];
  const td = pmToday(), meId = pmMe(), mine = PM.tasks.filter((t) => t.assignee === meId && pmOpen(t)), late = mine.filter((t) => t.due && t.due < td).length, tod = mine.filter((t) => t.due === td).length, out = [], dow = pmDow(td), nt = PM.topics.filter((x) => !x.done).length;
  if (late + tod) out.push([`${late + tod} ${late + tod === 1 ? 'To-do ist' : 'To-dos sind'} heute fällig${late ? ' oder überfällig' : ''}`, `Projekte & To-dos · ${mine.length} offen bei dir`, 'projekte:meine']); else if (mine.length) out.push([`${mine.length} offene ${mine.length === 1 ? 'Aufgabe' : 'Aufgaben'} bei dir`, 'Projekte & To-dos · nichts überfällig', 'projekte:meine']);
  if (dow >= 1 && dow <= 5 && !pmMyReport(td)) out.push(['Tagesreport für heute abgeben', pmHM() >= PM_REPORT ? 'Projekte & To-dos · jetzt fällig' : 'Projekte & To-dos · fällig um 16:30', 'projekte:report']);
  if (dow === PM_MEET.dow) out.push(['WE-Update heute um 10:30', `Projekte & To-dos · ${nt} ${nt === 1 ? 'Thema' : 'Themen'} auf der Agenda`, 'projekte:weupdate']); else if (dow === PM_MEET.dow - 1) out.push(['WE-Update morgen um 10:30', `Projekte & To-dos · ${nt} ${nt === 1 ? 'Thema' : 'Themen'} – jetzt noch eintragen`, 'projekte:weupdate']);
  return out;
}
// Start nach dem Login
function pmBoot() {
  pmBind(); if (!PM.tick) PM.tick = setInterval(pmTick, 30000);
  if (!pmHas()) { pmNudgeHide(); return; }
  const after = () => { if (typeof updateBell === 'function') updateBell(); if (location.hash === '#home' && typeof rHome === 'function' && !$('#app').hidden) rHome(); if (location.hash === '#projekte') pmRefresh(); pmTick(); };
  if (PM.ready) after(); else pmLoad().then(after);
}
