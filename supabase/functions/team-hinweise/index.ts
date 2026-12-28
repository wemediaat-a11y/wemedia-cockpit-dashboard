// WEMEDIA team-hinweise: E-Mail ans Team, wenn ein Briefing übergeben wird, Artur abgibt, jemand nachfragt oder ein Kunde reagiert.
// Die Einträge schreiben Auslöser in der Datenbank (post_hinweise, kampagne_hinweise) nach team_hinweise.
// Aufruf alle 2 Minuten durch pg_cron („team-hinweise“). Mehrere Einträge einer Person kommen in EINE Mail: verschickt wird, wenn 3 Minuten nichts Neues kam
// oder der älteste Eintrag 20 Minuten alt ist. Nur zwischen 7 und 20 Uhr (Wien), sonst am nächsten Morgen.
// Auth: Ticket aus agent_tickets (purpose 'team-hinweise'). {nur_zeigen:true} verschickt nichts. {test:true} schickt eine Mustermail nur an Admins aus team_mail.
// Secrets: RESEND_API_KEY (Pflicht), RESEND_FROM (optional).
import { createClient } from "npm:@supabase/supabase-js@2.49.1";
import { knopf, M, rahmen } from "./mail.ts";
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
const URL_ = "https://dashboard.wemedia.at/";
type H = { id: number; profile_id: string; client_id: number | null; art: string; titel: string; text: string; von: string; ziel: string; am: string; versuche: number };

const ART: Record<string, { eins: (h: H, k: string) => string; kopf: string }> = {
  briefing: { eins: (h, k) => `Neues Briefing: ${h.titel} (${k})`, kopf: "Neues Briefing" },
  auftrag: { eins: (h, k) => `Neuer Auftrag: Werbemittel für ${h.titel} (${k})`, kopf: "Neuer Auftrag für Werbemittel" },
  korrektur: { eins: (h, k) => `Korrektur: ${h.titel} (${k})`, kopf: "Korrektur" },
  abgabe: { eins: (h, k) => `${h.von || "Die Grafik"} hat abgegeben: ${h.titel} (${k})`, kopf: "Abgegeben, bitte prüfen" },
  frage: { eins: (h, k) => `Rückfrage von ${h.von}: ${h.titel} (${k})`, kopf: "Rückfrage" },
  antwort: { eins: (h, k) => `Antwort von ${h.von}: ${h.titel} (${k})`, kopf: "Antwort auf deine Rückfrage" },
  freigabe: { eins: (h, k) => `${k} hat freigegeben: ${h.titel}`, kopf: "Vom Kunden freigegeben" },
  wunsch: { eins: (h, k) => `${k} möchte eine Änderung: ${h.titel}`, kopf: "Kunde möchte eine Änderung" },
  kommentar: { eins: (h, k) => `${k} hat kommentiert: ${h.titel}`, kopf: "Kommentar vom Kunden" },
  termin: { eins: (h) => `Neuer Termin gebucht: ${h.titel}`, kopf: "Neuer Termin gebucht" },
  vertrag: { eins: (h, k) => `Vertrag mit ${k}: ${h.titel}`, kopf: "Vertrag läuft aus" },
};
const FOLGE = ["termin", "wunsch", "frage", "korrektur", "briefing", "auftrag", "abgabe", "antwort", "kommentar", "freigabe", "vertrag"];

function mail(name: string, L: H[], kunde: Record<string, string>) {
  const k = (h: H) => kunde[String(h.client_id)] ?? "WEMEDIA", link = (h: H) => URL_ + "#" + h.ziel;
  const kunden = [...new Set(L.map(k))];
  const betreff = L.length === 1 ? ART[L[0].art].eins(L[0], k(L[0])) : L.every((h) => h.art === "freigabe") && kunden.length === 1 ? `${kunden[0]} hat ${L.length} Mal freigegeben` : L.every((h) => h.art === "briefing") ? `${L.length} neue Briefings` : `${L.length} Neuigkeiten für dich`;
  const G = FOLGE.map((a) => [a, L.filter((h) => h.art === a)] as const).filter((x) => x[1].length);
  const zeig = (h: H) => h.text && !/^Freigegeben ✓$/.test(h.text) ? h.text.replace(/^(Korrektur|Änderung): /, "") : "";
  const text = `Hallo ${name},\n\n` + G.map(([a, X]) => `${ART[a].kopf}\n` + X.map((h) => `- ${h.titel} (${k(h)})${h.von ? `, von ${h.von}` : ""}${zeig(h) ? `\n  ${zeig(h).replace(/\n/g, "\n  ")}` : ""}\n  ${link(h)}`).join("\n")).join("\n\n") + `\n\nWEMEDIA Cockpit`;
  const html = rahmen(`<p style="margin:0 0 18px">Hallo ${esc(name)},</p>`
    + G.map(([a, X]) => `<p style="margin:24px 0 10px;font-size:18px;font-weight:bold;color:${M.text}">${ART[a].kopf}</p>` + X.map((h) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 8px"><tr><td bgcolor="${M.feld}" style="background:${M.feld};border-radius:14px;padding:14px 18px"><a href="${esc(link(h))}" style="color:${M.text};text-decoration:none"><span style="display:block;font-size:16px;font-weight:bold;line-height:1.35;color:${M.text}">${esc(h.titel)}</span><span style="display:block;font-size:13px;color:${M.grau};padding-top:3px">${esc(k(h))}${h.von ? ` &middot; ${esc(h.von)}` : ""}</span>${zeig(h) ? `<span style="display:block;font-size:14px;line-height:1.5;padding-top:8px;white-space:pre-line;color:${M.text}">${esc(zeig(h).slice(0, 400))}</span>` : ""}</a></td></tr></table>`).join("")).join("")
    + `<div style="height:20px;line-height:20px">&nbsp;</div>` + knopf(L.length === 1 ? "Im Cockpit öffnen" : "Alles im Cockpit ansehen", esc(L.length === 1 ? link(L[0]) : URL_ + "#home")), esc(L.slice(0, 3).map((h) => h.titel).join(", ")));
  return { betreff: betreff.slice(0, 160), text, html };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "POST" }, 405);
  try {
    const b = await req.json().catch(() => ({}));
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const t = String(b.ticket ?? "");
    if (t.length < 32) return json({ error: "Nicht berechtigt" }, 401);
    const { data: tk } = await sb.from("agent_tickets").select("token").eq("token", t).eq("purpose", "team-hinweise").gt("expires_at", new Date().toISOString()).maybeSingle();
    if (!tk) return json({ error: "Nicht berechtigt" }, 401);
    const key = Deno.env.get("RESEND_API_KEY"), von = Deno.env.get("RESEND_FROM") ?? "WEMEDIA Cockpit <cockpit@wemedia.at>";
    const senden = (an: string, m: ReturnType<typeof mail>, id: string) => fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": id }, body: JSON.stringify({ from: von, to: [an], subject: m.betreff, text: m.text, html: m.html }) });
    const { data: team, error: te } = await sb.from("team_mail").select("profile_id,mail,aktiv,hinweise,profiles(name,role)");
    if (te) return json({ error: te.message }, 500);
    // deno-lint-ignore no-explicit-any
    const P = Object.fromEntries(((team ?? []) as any[]).map((x) => [x.profile_id, { mail: x.mail as string, an: x.aktiv && x.hinweise, name: String(x.profiles?.name ?? "").split(" ")[0], role: x.profiles?.role as string }]));

    if (b.test) {
      if (!key) return json({ error: "RESEND_API_KEY fehlt" }, 503);
      const h = (i: number, art: string, titel: string, text: string, wer: string): H => ({ id: i, profile_id: "", client_id: 0, art, titel, text, von: wer, ziel: "home", am: "", versuche: 0 });
      const L = [h(1, "briefing", "Beispiel: Jänner Aktion", "Trainerin zeigt die Übung im Kursraum. Bitte echte Mitglieder, kein Stock.", "Natalie"), h(2, "wunsch", "Beispiel: Rückenübungen", "Bitte das Logo etwas größer.", "Kunde"), h(3, "freigabe", "Beispiel: Shake Bar", "Freigegeben ✓", "Kunde")];
      const out = [];
      for (const p of Object.values(P).filter((x) => x.role === "admin")) { const m = mail(p.name, L, { "0": "Musterkunde" }); m.betreff = "Test: " + m.betreff; const r = await senden(p.mail, m, "test-" + Date.now()); out.push(`${p.name}: ${r.ok ? "verschickt" : r.status + " " + (await r.text()).slice(0, 200)}`); }
      return json({ ok: true, out });
    }

    const { data, error } = await sb.from("team_hinweise").select("*").is("verschickt", null).lt("versuche", 5).order("id").limit(500);
    if (error) return json({ error: error.message }, 500);
    // Unbekannte Arten bleiben liegen, statt den ganzen Lauf abzubrechen
    const offen = ((data ?? []) as H[]).filter((h) => ART[h.art]), stunde = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Vienna", hour: "2-digit", hour12: false }).format(new Date()));
    if (b.nur_zeigen) return json({ stunde, schluessel: !!key, offen: offen.map((h) => ({ an: P[h.profile_id]?.name, art: h.art, titel: h.titel, von: h.von, ziel: h.ziel })) });
    if (!offen.length) return json({ ok: true, out: [] });
    if (stunde < 7 || stunde >= 20) return json({ ok: true, grund: "Nachtruhe", wartet: offen.length });
    if (!key) return json({ error: "RESEND_API_KEY fehlt" }, 503);
    const { data: cs } = await sb.from("clients").select("id,name");
    const kunde = Object.fromEntries((cs ?? []).map((c) => [String(c.id), c.name as string])), out: string[] = [], jetzt = Date.now();
    for (const pid of new Set(offen.map((h) => h.profile_id))) {
      let L = offen.filter((h) => h.profile_id === pid); const p = P[pid], ids = L.map((h) => h.id);
      if (!p || !p.an) { await sb.from("team_hinweise").update({ verschickt: new Date().toISOString(), fehler: "abgeschaltet" }).in("id", ids); continue; }
      const alt = jetzt - Date.parse(L[0].am), neu = jetzt - Date.parse(L[L.length - 1].am);
      if (neu < 3 * 6e4 && alt < 20 * 6e4) continue;
      // Derselbe Vorgang mehrfach: nur der letzte Stand zählt
      L = L.filter((h, i) => !L.slice(i + 1).some((x) => x.ziel === h.ziel && x.art === h.art && !["kommentar", "frage", "antwort", "termin"].includes(h.art)));
      // Erst belegen, dann senden: ein zweiter Lauf zur gleichen Zeit schickt nichts doppelt
      const { data: mein } = await sb.from("team_hinweise").update({ verschickt: new Date().toISOString(), versuche: L[0].versuche + 1, fehler: null }).in("id", ids).is("verschickt", null).select("id");
      if (!mein?.length) continue;
      const r = await senden(p.mail, mail(p.name, L, kunde), `hinweise-${pid}-${ids[ids.length - 1]}`);
      if (r.ok) out.push(`${p.name}: ${L.length} verschickt`);
      else { const f = `${r.status} ${(await r.text()).slice(0, 200)}`; await sb.from("team_hinweise").update({ verschickt: null, fehler: f }).in("id", ids); out.push(`${p.name}: Fehler ${f}`); }
    }
    return json({ ok: true, out });
  } catch (e) { return json({ error: String((e as Error).message ?? e) }, 500); }
});
