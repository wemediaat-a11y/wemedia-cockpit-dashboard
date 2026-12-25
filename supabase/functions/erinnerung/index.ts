// WEMEDIA erinnerung: E-Mail um 16:30 an alle, die ihren Tagesreport noch nicht abgegeben haben.
// Aufruf durch pg_cron (Job „tagesreport-erinnerung“), Mo–Fr um 14:30 und 15:30 UTC – verschickt wird nur in der Stunde, in der es in Wien 16 Uhr ist.
// Auth: Ticket aus agent_tickets mit purpose 'erinnerung' im Feld „ticket“. {nur_zeigen:true} verschickt nichts und zeigt, wer dran wäre. {test:true} schickt eine Testmail nur an Admins aus team_mail.
// Secrets: RESEND_API_KEY (Pflicht), RESEND_FROM (optional). Empfänger: Tabelle team_mail. Doppelt senden verhindert mail_log.
import { createClient } from "npm:@supabase/supabase-js@2.49.1";
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });

function wien(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Vienna", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hour12: false, weekday: "short" }).formatToParts(d).map((x) => [x.type, x.value]));
  return { tag: `${p.year}-${p.month}-${p.day}`, stunde: Number(p.hour), wt: p.weekday };
}
// gesetzliche Feiertage in Österreich
function feiertag(tag: string) {
  if (["01-01", "01-06", "05-01", "08-15", "10-26", "11-01", "12-08", "12-25", "12-26"].includes(tag.slice(5))) return true;
  const y = Number(tag.slice(0, 4)), a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const o = Date.UTC(y, Math.floor((h + l - 7 * m + 114) / 31) - 1, ((h + l - 7 * m + 114) % 31) + 1);
  return [1, 39, 50, 60].some((n) => new Date(o + n * 864e5).toISOString().slice(0, 10) === tag);
}
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "POST" }, 405);
  try {
    const b = await req.json().catch(() => ({}));
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const t = String(b.ticket ?? "");
    if (t.length < 32) return json({ error: "Nicht berechtigt" }, 401);
    const { data: tk } = await sb.from("agent_tickets").select("token").eq("token", t).eq("purpose", "erinnerung").gt("expires_at", new Date().toISOString()).maybeSingle();
    if (!tk) return json({ error: "Nicht berechtigt" }, 401);

    const w = wien(), key = Deno.env.get("RESEND_API_KEY");
    const frei = ["Sat", "Sun"].includes(w.wt) || feiertag(w.tag);
    const [{ data: team, error }, { data: reps, error: e2 }] = await Promise.all([
      sb.from("team_mail").select("profile_id,mail,profiles(name,role)").eq("aktiv", true),
      sb.from("pm_reports").select("user_id").eq("day", w.tag),
    ]);
    if (error || e2) return json({ error: (error ?? e2)!.message }, 500);
    const fertig = new Set((reps ?? []).map((r) => r.user_id));
    // deno-lint-ignore no-explicit-any
    const offen = ((team ?? []) as any[]).filter((x) => !fertig.has(x.profile_id)).map((x) => ({ id: x.profile_id, mail: x.mail as string, name: String(x.profiles?.name ?? "").split(" ")[0] }));
    if (b.nur_zeigen) return json({ ...w, frei, schluessel: !!key, offen: offen.map((x) => x.name) });
    const test = b.test === true;
    if (!test && frei) return json({ ok: true, grund: "Wochenende oder Feiertag" });
    if (!test && w.stunde !== 16) return json({ ok: true, grund: "nicht 16 Uhr in Wien" });
    if (!key) return json({ error: "RESEND_API_KEY fehlt – Versand noch nicht eingerichtet" }, 503);

    const out: string[] = [];
    // deno-lint-ignore no-explicit-any
    const admins = new Set(((team ?? []) as any[]).filter((x) => x.profiles?.role === "admin").map((x) => x.profile_id));
    for (const p of test ? offen.filter((x) => admins.has(x.id)) : offen) {
      const cl = test ? { error: null } : await sb.from("mail_log").insert({ profile_id: p.id, art: "tagesreport", tag: w.tag });
      if (cl.error) { out.push(`${p.name}: schon verschickt`); continue; }
      const link = "https://dashboard.wemedia.at/#projekte";
      const r = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: Deno.env.get("RESEND_FROM") ?? "WEMEDIA Cockpit <cockpit@wemedia.at>",
          to: [p.mail],
          subject: (test ? "Test: " : "") + "Dein Tagesreport für heute",
          text: `Hallo ${p.name},\n\nes ist 16:30, Zeit für deinen Tagesreport: Was hast du heute erledigt und wie lange hat es ungefähr gedauert?\n\nJetzt ausfüllen: ${link}\n\nWas du heute im Cockpit abgehakt hast, ist schon vorbereitet.\n\nWEMEDIA Cockpit`,
          html: `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#141416;max-width:480px"><p>Hallo ${esc(p.name)},</p><p>es ist 16:30, Zeit für deinen Tagesreport: Was hast du heute erledigt und wie lange hat es ungefähr gedauert?</p><p style="margin:22px 0"><a href="${link}" style="background:#cefb56;color:#141416;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:99px;display:inline-block">Tagesreport ausfüllen</a></p><p style="color:#77777f;font-size:13px">Was du heute im Cockpit abgehakt hast, ist schon vorbereitet.</p></div>`,
        }),
      });
      if (r.ok) out.push(`${p.name}: verschickt`);
      else { if (!test) await sb.from("mail_log").delete().eq("profile_id", p.id).eq("art", "tagesreport").eq("tag", w.tag); out.push(`${p.name}: Fehler ${r.status} ${(await r.text()).slice(0, 200)}`); }
    }
    return json({ ok: true, out });
  } catch (e) { return json({ error: String((e as Error).message ?? e) }, 500); }
});
