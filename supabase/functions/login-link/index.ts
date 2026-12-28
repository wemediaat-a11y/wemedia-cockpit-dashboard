// WEMEDIA login-link: Login-Link und Einladung per E-Mail über Resend (die eingebauten Supabase-Mails gehen nur an Projektmitglieder).
//   {email}                    → öffentlich: schickt einen Login-Link, wenn die Adresse in profiles, invites oder team_mail steht. Antwort ist immer gleich.
//   {email, einladung:true}    → Einladung mit Anleitung; nur für Admins (Login) oder mit „ticket“ aus agent_tickets (purpose 'einladung').
//   {email, einladung:true, vorschau:true} → verschickt nichts, gibt genau diese E-Mail zurück {an, von, betreff, html, zuletzt}.
// Bremse: Tabelle login_mails (1 Mail pro Minute und Adresse, 6 pro Stunde, insgesamt 40 pro Stunde).
import { createClient } from "npm:@supabase/supabase-js@2.49.1";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
const SEITE = "https://dashboard.wemedia.at/";

// Was die Person im Cockpit macht, je Rolle
const AUFGABE: Record<string, string> = {
  admin: "Dort siehst du alle Kunden, Beiträge, Kampagnen und Aufgaben auf einen Blick.",
  smm: "Dort planst du Beiträge, schreibst Briefings, lädst Bilder und Videos hoch und holst die Freigaben der Kunden ein.",
  grafik: "Dort findest du deine Briefings mit allen Vorlagen und gibst fertige Bilder und Videos ab.",
  performance: "Dort siehst du bei jedem Kunden, was zu tun ist, legst Kampagnen an und behältst Zahlen und Reports im Blick.",
  sales: "Dort findest du deine Leads, Calls und Angebote.",
};
// Eine Stelle für Versand und Vorschau, damit beides immer gleich aussieht
function brief(einladung: boolean, name: string, rolle: string, link: string) {
  const vor = String(name || "").split(" ")[0], knopf = einladung ? "Einladung annehmen" : "Jetzt anmelden";
  const text1 = einladung ? `du bist zum WEMEDIA Cockpit eingeladen. ${AUFGABE[rolle] ?? "Dort planen wir Beiträge und Kampagnen für unsere Kunden."}` : "hier ist dein Login-Link für das WEMEDIA Cockpit.";
  const danach = [
    "Fragt die Seite zuerst nach dem Team-Passwort, bekommst du es von Camillo.",
    `Der Link gilt eine Stunde und nur einmal. Ist er abgelaufen, öffne ${SEITE.replace(/^https:\/\/|\/$/g, "")}, gib diese E-Mail-Adresse ein und du bekommst einen neuen.`,
  ];
  const f = "font-family:Arial,Helvetica,sans-serif";
  return {
    betreff: einladung ? "Einladung zum WEMEDIA Cockpit" : "Dein Login-Link für das WEMEDIA Cockpit",
    text: `Hallo ${vor},\n\n${text1}\n\n${knopf}: ${link}\n\n${danach.join("\n\n")}\n\nWEMEDIA Cockpit`,
    html: `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:0;background:#ebeaef"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#ebeaef"><tr><td align="center" style="padding:28px 14px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px">`
      + `<tr><td bgcolor="#141416" style="background:#141416;border-radius:22px 22px 0 0;padding:22px 30px"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td style="padding-right:12px"><img src="${SEITE}icon.png" width="34" height="34" alt="" style="display:block;border:0"></td><td style="${f};font-size:16px;font-weight:bold;letter-spacing:1px;color:#ffffff">WEMEDIA <span style="font-weight:normal;color:#cefb56">Cockpit</span></td></tr></table></td></tr>`
      + `<tr><td bgcolor="#ffffff" style="background:#ffffff;border-radius:0 0 22px 22px;padding:30px;${f};color:#141416"><p style="margin:0 0 14px;font-size:24px;line-height:1.25;font-weight:bold">Hallo ${esc(vor)},</p><p style="margin:0 0 24px;font-size:16px;line-height:1.55">${esc(text1)}</p>`
      + `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="#cefb56" style="background:#cefb56;border-radius:99px"><a href="${esc(link)}" style="${f};display:inline-block;padding:14px 28px;font-size:16px;font-weight:bold;color:#141416;text-decoration:none">${knopf}</a></td></tr></table>`
      + `<div style="border-top:1px solid #e6e5eb;margin:28px 0 0;padding-top:18px">${danach.map((x, i) => `<p style="margin:${i ? 10 : 0}px 0 0;font-size:13px;line-height:1.55;color:#5c5c66">${esc(x)}</p>`).join("")}</div></td></tr></table></td></tr></table></body></html>`,
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST" }, 405);
  try {
    const b = await req.json().catch(() => ({}));
    const email = String(b.email ?? "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) return json({ error: "E-Mail ungültig" }, 400);
    const url = Deno.env.get("SUPABASE_URL")!;
    const sb = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const einladung = b.einladung === true;

    if (einladung) {
      let darf = false;
      const t = String(b.ticket ?? "");
      if (t.length >= 32) {
        const { data } = await sb.from("agent_tickets").delete().eq("token", t).eq("purpose", "einladung").gt("expires_at", new Date().toISOString()).select("token");
        darf = !!data?.length;
      } else {
        const { data: { user } } = await sb.auth.getUser((req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, ""));
        if (user) darf = (await sb.from("profiles").select("role").eq("id", user.id).maybeSingle()).data?.role === "admin";
      }
      if (!darf) return json({ error: "Nur für Admins" }, 403);
    }

    // Zu welchem Login gehört die Adresse? team_mail = echte Postfächer zu Logins mit Platzhalter-Adresse
    let login = "", name = "", rolle = "", an = email;
    const { data: p } = await sb.from("profiles").select("id,email,name,role").eq("email", email).maybeSingle();
    if (p) { login = p.email; name = p.name; rolle = p.role; }
    if (!login) {
      const { data: m } = await sb.from("team_mail").select("profiles(email,name,role)").eq("mail", email).eq("aktiv", true).maybeSingle();
      // deno-lint-ignore no-explicit-any
      const q = (m as any)?.profiles; if (q) { login = q.email; name = q.name; rolle = q.role; }
    }
    if (!login) {
      const { data: i } = await sb.from("invites").select("email,name,role").eq("email", email).maybeSingle();
      if (i) { login = i.email; name = i.name; rolle = i.role; }
    }
    if (!login) return einladung ? json({ error: "Diese Adresse ist im Team nicht hinterlegt" }, 404) : json({ ok: true });
    // Einladung an einen Login mit Platzhalter-Adresse geht an das echte Postfach
    if (einladung && p && /\.test$/.test(email)) an = (await sb.from("team_mail").select("mail").eq("profile_id", p.id).eq("aktiv", true).maybeSingle()).data?.mail ?? email;
    if (/\.test$/.test(an)) return json({ error: "Diese Adresse hat kein Postfach" }, 400);
    const von = Deno.env.get("RESEND_FROM") ?? "WEMEDIA Cockpit <cockpit@wemedia.at>";
    if (einladung && b.vorschau === true) {
      const m = brief(true, name, rolle, "#");
      const { data: z } = await sb.from("login_mails").select("am").eq("email", an).eq("art", "einladung").order("am", { ascending: false }).limit(1).maybeSingle();
      return json({ an, von, betreff: m.betreff, html: m.html, zuletzt: z?.am ?? null });
    }

    const seit = (min: number) => new Date(Date.now() - min * 6e4).toISOString();
    const { data: letzte } = await sb.from("login_mails").select("email,am").gt("am", seit(60));
    const L = letzte ?? [], ich = L.filter((x) => x.email === an);
    if (L.length >= 40 || ich.length >= 6 || ich.some((x) => new Date(x.am).getTime() > Date.now() - 6e4)) return json({ error: "Gerade schon verschickt. Bitte kurz warten und das Postfach prüfen." }, 429);

    const key = Deno.env.get("RESEND_API_KEY");
    if (!key) return json({ error: "Mailversand ist noch nicht eingerichtet" }, 503);
    const { data: g, error } = await sb.auth.admin.generateLink({ type: "magiclink", email: login });
    if (error) throw error;
    const link = `${SEITE}#anmelden/${g.properties.verification_type}/${g.properties.hashed_token}`;
    const { data: zeile } = await sb.from("login_mails").insert({ email: an, art: einladung ? "einladung" : "login" }).select("id").single();

    const m = brief(einladung, name, rolle, link);
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: von, to: [an], subject: m.betreff, text: m.text, html: m.html,
      }),
    });
    if (!r.ok) {
      const f = (await r.text()).slice(0, 300); console.error("resend", r.status, f);
      if (zeile) await sb.from("login_mails").delete().eq("id", zeile.id);
      return json({ error: `Die E-Mail konnte nicht verschickt werden (${r.status})`, ...(einladung ? { grund: f } : {}) }, 502);
    }
    if (einladung) await sb.from("events").insert({ type: "team.invite", payload: { email: an } });
    return json({ ok: true, ...(einladung ? { an, id: (await r.json()).id } : {}) });
  } catch (e) { console.error(e); return json({ error: "Das hat nicht geklappt. Bitte nochmal versuchen." }, 500); }
});
