// WEMEDIA login-link: Link zum Festlegen des Passworts und Einladung per E-Mail über Resend (die eingebauten Supabase-Mails gehen nur an Projektmitglieder).
//   {email}                    → öffentlich: schickt einen Login-Link, wenn die Adresse in profiles, invites oder team_mail steht. Antwort ist immer gleich.
//   {email, einladung:true}    → Einladung mit Anleitung; nur für Admins (Login) oder mit „ticket“ aus agent_tickets (purpose 'einladung').
//   {email, einladung:true, vorschau:true} → verschickt nichts, gibt genau diese E-Mail zurück {an, von, betreff, html, zuletzt}.
// Bremse: Tabelle login_mails (1 Mail pro Minute und Adresse, 6 pro Stunde, insgesamt 40 pro Stunde).
import { createClient } from "npm:@supabase/supabase-js@2.49.1";
import { knopf, M, rahmen } from "./mail.ts";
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
  const vor = String(name || "").split(" ")[0], ktext = "Passwort festlegen";
  const text1 = einladung ? `du bist zum WEMEDIA Cockpit eingeladen. ${AUFGABE[rolle] ?? "Dort planen wir Beiträge und Kampagnen für unsere Kunden."}` : "mit diesem Link legst du dein Passwort für das WEMEDIA Cockpit fest und bist gleich angemeldet.";
  const danach = [
    `Ab dann meldest du dich immer auf ${SEITE.replace(/^https:\/\/|\/$/g, "")} mit deiner E-Mail-Adresse und deinem Passwort an.`,
    "Der Link gilt eine Stunde und nur einmal. Ist er abgelaufen, klick auf der Anmeldeseite auf „Passwort vergessen oder noch keines?“.",
  ];
  return {
    betreff: einladung ? "Einladung zum WEMEDIA Cockpit" : "Dein Passwort für das WEMEDIA Cockpit",
    text: `Hallo ${vor},\n\n${text1}\n\n${ktext}: ${link}\n\n${danach.join("\n\n")}\n\nWEMEDIA Cockpit`,
    html: rahmen(`<p style="margin:0 0 14px;font-size:24px;line-height:1.25;font-weight:bold;color:${M.text}">Hallo ${esc(vor)},</p><p style="margin:0 0 24px">${esc(text1)}</p>` + knopf(ktext, esc(link))
      + `<div style="border-top:1px solid ${M.linie};margin:28px 0 0;padding-top:18px">${danach.map((x, i) => `<p style="margin:${i ? 10 : 0}px 0 0;font-size:13px;line-height:1.55;color:${M.grau}">${esc(x)}</p>`).join("")}</div>`),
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
    let login = "", name = "", rolle = "", an = email, p0 = "";
    const { data: p } = await sb.from("profiles").select("id,email,name,role").eq("email", email).maybeSingle();
    if (p) { login = p.email; name = p.name; rolle = p.role; p0 = p.id; }
    if (!login) {
      const { data: m } = await sb.from("team_mail").select("profiles(id,email,name,role)").eq("mail", email).eq("aktiv", true).maybeSingle();
      // deno-lint-ignore no-explicit-any
      const q = (m as any)?.profiles; if (q) { login = q.email; name = q.name; rolle = q.role; p0 = q.id; }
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
    // Login mit Platzhalter-Adresse (.test): ab jetzt gilt das echte Postfach, damit die Anmeldung mit dieser E-Mail klappt
    if (/\.test$/.test(login) && p0) {
      const { error: e1 } = await sb.auth.admin.updateUserById(p0, { email: an, email_confirm: true });
      if (e1) throw e1;
      const { error: e2 } = await sb.from("profiles").update({ email: an }).eq("id", p0);
      if (e2) throw e2;
      await sb.from("invites").update({ email: an }).eq("email", login);
      await sb.from("events").insert({ type: "team.email", payload: { from: login, to: an, by: "login-link" } });
      login = an;
    }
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
