// WEMEDIA login-link: Login-Link und Einladung per E-Mail über Resend (die eingebauten Supabase-Mails gehen nur an Projektmitglieder).
//   {email}                    → öffentlich: schickt einen Login-Link, wenn die Adresse in profiles, invites oder team_mail steht. Antwort ist immer gleich.
//   {email, einladung:true}    → Einladung mit Anleitung; nur für Admins (Login) oder mit „ticket“ aus agent_tickets (purpose 'einladung').
// Bremse: Tabelle login_mails (1 Mail pro Minute und Adresse, 6 pro Stunde, insgesamt 40 pro Stunde).
import { createClient } from "npm:@supabase/supabase-js@2.49.1";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
const SEITE = "https://dashboard.wemedia.at/";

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
    let login = "", name = "";
    const { data: p } = await sb.from("profiles").select("email,name").eq("email", email).maybeSingle();
    if (p) { login = p.email; name = p.name; }
    if (!login) {
      const { data: m } = await sb.from("team_mail").select("profiles(email,name)").eq("mail", email).eq("aktiv", true).maybeSingle();
      // deno-lint-ignore no-explicit-any
      const q = (m as any)?.profiles; if (q) { login = q.email; name = q.name; }
    }
    if (!login) {
      const { data: i } = await sb.from("invites").select("email,name").eq("email", email).maybeSingle();
      if (i) { login = i.email; name = i.name; }
    }
    if (!login) return einladung ? json({ error: "Diese Adresse ist im Team nicht hinterlegt" }, 404) : json({ ok: true });
    if (/\.test$/.test(email)) return json({ error: "Diese Adresse hat kein Postfach" }, 400);

    const seit = (min: number) => new Date(Date.now() - min * 6e4).toISOString();
    const { data: letzte } = await sb.from("login_mails").select("email,am").gt("am", seit(60));
    const L = letzte ?? [], ich = L.filter((x) => x.email === email);
    if (L.length >= 40 || ich.length >= 6 || ich.some((x) => new Date(x.am).getTime() > Date.now() - 6e4)) return json({ error: "Gerade schon verschickt. Bitte kurz warten und das Postfach prüfen." }, 429);

    const key = Deno.env.get("RESEND_API_KEY");
    if (!key) return json({ error: "Mailversand ist noch nicht eingerichtet" }, 503);
    const { data: g, error } = await sb.auth.admin.generateLink({ type: "magiclink", email: login });
    if (error) throw error;
    const link = `${SEITE}#anmelden/${g.properties.verification_type}/${g.properties.hashed_token}`;
    const { data: zeile } = await sb.from("login_mails").insert({ email, art: einladung ? "einladung" : "login" }).select("id").single();

    const vor = String(name || "").split(" ")[0];
    const absatz = einladung
      ? ["du bist zum WEMEDIA Cockpit eingeladen. Dort planen wir Beiträge und Kampagnen, laden Bilder und Videos hoch und holen die Freigaben der Kunden ein."]
      : ["hier ist dein Login-Link für das WEMEDIA Cockpit."];
    const knopf = einladung ? "Einladung annehmen" : "Jetzt anmelden";
    const danach = [
      "Fragt die Seite zuerst nach dem Team-Passwort, bekommst du es von Camillo.",
      `Der Link gilt eine Stunde und nur einmal. Ist er abgelaufen, öffne ${SEITE.replace(/^https:\/\/|\/$/g, "")}, gib diese E-Mail-Adresse ein und du bekommst einen neuen.`,
    ];
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: Deno.env.get("RESEND_FROM") ?? "WEMEDIA Cockpit <cockpit@wemedia.at>",
        to: [email],
        subject: einladung ? "Einladung zum WEMEDIA Cockpit" : "Dein Login-Link für das WEMEDIA Cockpit",
        text: `Hallo ${vor},\n\n${absatz.join("\n\n")}\n\n${knopf}: ${link}\n\n${danach.join("\n\n")}\n\nWEMEDIA Cockpit`,
        html: `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#141416;max-width:480px"><p>Hallo ${esc(vor)},</p>${absatz.map((x) => `<p>${esc(x)}</p>`).join("")}<p style="margin:24px 0"><a href="${esc(link)}" style="background:#cefb56;color:#141416;text-decoration:none;font-weight:bold;padding:13px 24px;border-radius:99px;display:inline-block">${knopf}</a></p>${danach.map((x) => `<p style="color:#5c5c66;font-size:13px">${esc(x)}</p>`).join("")}<p>WEMEDIA Cockpit</p></div>`,
      }),
    });
    if (!r.ok) {
      const f = (await r.text()).slice(0, 300); console.error("resend", r.status, f);
      if (zeile) await sb.from("login_mails").delete().eq("id", zeile.id);
      return json({ error: `Die E-Mail konnte nicht verschickt werden (${r.status})`, ...(einladung ? { grund: f } : {}) }, 502);
    }
    if (einladung) await sb.from("events").insert({ type: "team.invite", payload: { email } });
    return json({ ok: true, ...(einladung ? { id: (await r.json()).id } : {}) });
  } catch (e) { console.error(e); return json({ error: "Das hat nicht geklappt. Bitte nochmal versuchen." }, 500); }
});
