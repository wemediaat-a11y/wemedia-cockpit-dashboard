// WEMEDIA angebot: Angebote aus dem CRM in sevDesk anlegen (dort entsteht die Nummer) und als PDF an den Kunden schicken.
// Nur Admin und Setter/Closer. Das PDF baut das Cockpit (angebot.js), sevDesk bekommt dieselben Positionen.
//   {action:"stand"}                                   → {sevdesk:true|false, hinweis?}
//   {action:"anlegen", deal_id, fassung, firma, titel, positionen, netto, text} → {id, nummer, am}
//   {action:"senden", id, an, betreff, text, pdf}      → {an, am, nummer, sevdesk_ok}
//   {action:"test", betreff, text, pdf}                → schickt nur an den angemeldeten Benutzer, nichts in sevDesk
// Secrets: SEVDESK_TOKEN (sevDesk → Einstellungen → Benutzer → API-Token), RESEND_API_KEY, RESEND_FROM (optional).
import { createClient } from "npm:@supabase/supabase-js@2.49.1";
import { rahmen } from "./mail.ts";

const cors = { "Access-Control-Allow-Origin": "https://dashboard.wemedia.at", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
const mailOk = (m: string) => /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/.test(m);
const txt = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
// deno-lint-ignore no-explicit-any
type J = any;
class Klar extends Error { constructor(m: string, public status = 400) { super(m); } }

const SD = "https://my.sevdesk.de/api/v1";
async function sd(method: string, pfad: string, body?: unknown): Promise<J> {
  const token = Deno.env.get("SEVDESK_TOKEN")?.trim();
  if (!token) throw new Klar("sevDesk ist noch nicht verbunden: Der API-Schlüssel fehlt.", 503);
  const r = await fetch(SD + pfad, { method, signal: AbortSignal.timeout(20000), headers: { Authorization: token, Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text();
  let j: J = null;
  try { j = JSON.parse(t); } catch { /* keine JSON-Antwort */ }
  if (r.status === 401) throw new Klar("sevDesk lehnt den Schlüssel ab. Bitte einen neuen API-Schlüssel hinterlegen.", 503);
  if (!r.ok || j?.error) { console.error("sevdesk", method, pfad.split("?")[0], r.status, t.slice(0, 600)); throw new Klar(`sevDesk meldet einen Fehler (${r.status}): ${txt(j?.error?.message ?? j?.message ?? "keine Angabe", 200)}`, 502); }
  return j?.objects ?? j;
}
const eins = (o: J) => Array.isArray(o) ? o[0] : o;
const klein = (s: unknown) => String(s ?? "").trim().toLowerCase().replace(/\s+/g, " ");

// Nächste Angebotsnummer aus dem Nummernkreis von sevDesk. Ist sie schon vergeben, wird weitergezählt.
async function nummer() {
  const s = eins(await sd("GET", "/SevSequence/Factory/getByType?objectType=Order&type=AN"));
  const n = Number(s?.nextSequence);
  if (!Number.isInteger(n) || !String(s?.format ?? "").includes("%NUMBER")) throw new Klar("Der Nummernkreis für Angebote konnte in sevDesk nicht gelesen werden.", 502);
  for (let i = 0; i < 25; i++) {
    const v = String(s.format).replace("%NUMBER", String(n + i)), da = await sd("GET", "/Order?limit=5&orderNumber=" + encodeURIComponent(v));
    if (!(Array.isArray(da) ? da : []).some((o: J) => klein(o.orderNumber) === klein(v))) return v;
  }
  throw new Klar("Keine freie Angebotsnummer in sevDesk gefunden.", 502);
}
async function oesterreich() {
  const L = await sd("GET", "/StaticCountry?limit=1000");
  const a = (Array.isArray(L) ? L : []).find((c: J) => klein(c.code) === "at");
  if (!a) throw new Klar("Österreich wurde in der Länderliste von sevDesk nicht gefunden.", 502);
  return Number(a.id);
}
// Kunde: gleicher Name und gleiche PLZ bzw. UID → vorhandener Kontakt, sonst neu
async function kontakt(f: J, land: number) {
  const L = await sd("GET", "/Contact?depth=0&limit=50&name=" + encodeURIComponent(f.legal));
  const gleich = (Array.isArray(L) ? L : []).filter((c: J) => klein(c.name) === klein(f.legal));
  if (gleich.length) return Number((gleich.find((c: J) => f.uid && klein(c.vatNumber) === klein(f.uid)) ?? gleich[0]).id);
  const nr = await sd("GET", "/Contact/Factory/getNextCustomerNumber").catch(() => null);
  const c = eins(await sd("POST", "/Contact", { name: f.legal, category: { id: 3, objectName: "Category" }, ...(typeof nr === "string" && nr ? { customerNumber: nr } : {}), ...(f.uid ? { vatNumber: f.uid } : {}) }));
  const id = Number(c?.id);
  if (!id) throw new Klar("Der Kunde konnte in sevDesk nicht angelegt werden.", 502);
  const an = { id, objectName: "Contact" };
  // Adresse und Kontaktwege sind Beiwerk: Klappt eines nicht, steht die Adresse trotzdem im Angebot
  await Promise.allSettled([
    sd("POST", "/ContactAddress", { contact: an, street: f.street, zip: f.zip, city: f.city, country: { id: land, objectName: "StaticCountry" }, category: { id: 47, objectName: "Category" }, name: f.legal }),
    sd("POST", "/CommunicationWay", { contact: an, type: "EMAIL", value: f.email, key: { id: 2, objectName: "CommunicationWayKey" }, main: true }),
    ...(f.phone ? [sd("POST", "/CommunicationWay", { contact: an, type: "PHONE", value: f.phone, key: { id: 2, objectName: "CommunicationWayKey" }, main: true })] : []),
  ]);
  return id;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Nur POST" }, 405);
  try {
    const auth = req.headers.get("Authorization") ?? "", url = Deno.env.get("SUPABASE_URL")!;
    const als = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
    const { data: { user } } = await als.auth.getUser(auth.replace(/^Bearer\s+/i, ""));
    if (!user) return json({ error: "Nicht angemeldet" }, 401);
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const [{ data: ich }, { data: tm }] = await Promise.all([admin.from("profiles").select("role,name,email").eq("id", user.id).maybeSingle(), admin.from("team_mail").select("mail").eq("profile_id", user.id).maybeSingle()]);
    if (!ich || !["admin", "sales"].includes(ich.role)) return json({ error: "Nur für Geschäftsführung und Setter/Closer" }, 403);
    const meine = [tm?.mail, ich.email, user.email].find((m) => m && mailOk(m) && !/\.test$/.test(m)) as string | undefined;
    const b = await req.json().catch(() => ({}));

    if (b.action === "stand") {
      if (!Deno.env.get("SEVDESK_TOKEN")) return json({ sevdesk: false, hinweis: "Der API-Schlüssel von sevDesk fehlt noch.", meine });
      try { await sd("GET", "/SevUser?limit=1"); return json({ sevdesk: true, meine }); } catch (e) { return json({ sevdesk: false, hinweis: (e as Error).message, meine }); }
    }

    if (b.action === "anlegen") {
      const deal = txt(b.deal_id, 60), fassung = txt(b.fassung, 60), F = b.firma ?? {};
      const f = { legal: txt(F.legal, 200), street: txt(F.street, 200), zip: txt(F.zip, 12), city: txt(F.city, 120), uid: txt(F.uid, 30).replace(/\s/g, ""), contact: txt(F.contact, 120), email: txt(F.email, 200), phone: txt(F.phone, 60) };
      if (!deal || !fassung || !f.legal || !f.street || !f.zip || !f.city) throw new Klar("Es fehlen Firmendaten: Name, Straße, PLZ und Ort sind nötig.");
      // Außerhalb Österreichs gelten andere Steuerregeln (z. B. Reverse Charge): nicht automatisch mit 20 % verschicken
      if (!/^\d{4}$/.test(f.zip) || (f.uid && !/^ATU\d{8}$/i.test(f.uid))) throw new Klar("PLZ oder UID sehen nicht nach Österreich aus. Automatisch geht es nur mit 20 % österreichischer USt. Bitte Daten prüfen oder das Angebot direkt in sevDesk anlegen.");
      const P = (Array.isArray(b.positionen) ? b.positionen : []).slice(0, 40).map((p: J) => ({ name: txt(p.name, 200), menge: Number(p.menge), preis: Math.round(Number(p.preis) * 100) / 100, text: txt(p.text, 1500) }));
      const netto = Math.round(P.reduce((s: number, p: J) => s + p.menge * p.preis, 0) * 100) / 100;
      if (!P.length || P.some((p: J) => !p.name || !(p.menge > 0) || !Number.isFinite(p.preis) || p.preis < 0) || !(netto > 0) || Math.abs(netto - Number(b.netto)) > 0.01) throw new Klar("Die Preise passen nicht zusammen. Bitte das Angebot nochmal speichern.");

      // Jede Fassung wird nur einmal angelegt, auch bei Doppelklick oder zwei offenen Fenstern
      let { data: z } = await admin.from("angebote").insert({ deal_id: deal, fassung, firma: f.legal, netto, erstellt_von: user.id }).select("*").maybeSingle();
      if (!z) {
        const { data: alt } = await admin.from("angebote").select("*").eq("deal_id", deal).eq("fassung", fassung).maybeSingle();
        if (!alt) throw new Klar("Das Angebot konnte nicht vorgemerkt werden.", 500);
        if (alt.nummer) return json({ id: alt.id, nummer: alt.nummer, am: alt.created_at });
        if (alt.status === "laeuft") throw new Klar(Date.now() - Date.parse(alt.updated_at) < 180000 ? "Dieses Angebot wird gerade schon angelegt. Bitte kurz warten." : "Beim letzten Versuch ist die Verbindung abgebrochen. Bitte in sevDesk nachsehen, ob das Angebot dort schon steht, und es danach im CRM neu speichern.", 409);
        const { data: neu } = await admin.from("angebote").update({ status: "laeuft", netto, firma: f.legal, updated_at: new Date().toISOString() }).eq("id", alt.id).eq("status", "fehler").select("*").maybeSingle();
        if (!neu) throw new Klar("Dieses Angebot wird gerade schon angelegt. Bitte kurz warten.", 409);
        z = neu;
      }
      let gesendet = false;
      try {
        const [land, SU, ver, L] = await Promise.all([oesterreich(), sd("GET", "/SevUser?limit=20"), sd("GET", "/Tools/bookkeepingSystemVersion").catch(() => null), sd("GET", "/Order?orderType=AN&limit=20&orderBy[0][field]=create&orderBy[0][arrangement]=desc").catch(() => [])]);
        const kid = await kontakt(f, land), nr = await nummer();
        // Steuertext und Ansprechperson vom letzten Angebot mit 20 % USt übernehmen, damit alles aussieht wie gewohnt
        const v = (Array.isArray(L) ? L : []).find((o: J) => /20/.test(String(o.taxText ?? "")) && (o.taxType ?? "default") === "default");
        const person = Number(v?.contactPerson?.id) || Number(((Array.isArray(SU) ? SU : [SU]).find((u: J) => klein(u?.email) === klein(meine)) ?? eins(SU))?.id);
        const neu2 = String(eins(ver)?.version ?? "") === "2.0";
        gesendet = true;
        const r = await sd("POST", "/Order/Factory/saveOrder", {
          order: { objectName: "Order", mapAll: true, orderNumber: nr, contact: { id: kid, objectName: "Contact" }, orderDate: new Date().toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Vienna" }), status: 100, header: "Angebot " + nr, headText: esc(txt(b.titel, 200)), footText: esc(txt(b.text, 1500)).replace(/\n/g, "<br>"), addressCountry: { id: land, objectName: "StaticCountry" }, address: [f.legal, f.contact, f.street, `${f.zip} ${f.city}`].filter(Boolean).join("\n"), version: 0, smallSettlement: false, contactPerson: { id: person, objectName: "SevUser" }, taxRate: 0, taxText: v?.taxText ?? "Umsatzsteuer 20%", ...(neu2 ? { taxRule: { id: "1", objectName: "TaxRule" } } : { taxType: "default" }), orderType: "AN", currency: "EUR", showNet: true },
          orderPosSave: P.map((p: J, i: number) => ({ objectName: "OrderPos", mapAll: true, quantity: p.menge, price: p.preis, name: p.name, unity: { id: 1, objectName: "Unity" }, positionNumber: i, text: p.text, optional: false, taxRate: 20 })),
          orderPosDelete: null,
        });
        const o = eins(r)?.order ?? eins(r), oid = o?.id ? String(o.id) : "";
        if (!oid) throw new Klar("sevDesk hat das Angebot nicht bestätigt. Bitte dort nachsehen.", 502);
        // Gegenprobe: Netto in sevDesk muss auf den Cent stimmen, sonst wird nicht verschickt
        const fertig = eins(await sd("GET", "/Order/" + encodeURIComponent(oid))), sn = Number(fertig?.sumNet), sb = Number(fertig?.sumGross);
        const passt = Math.abs(sn - netto) < 0.015 && Math.abs(sb - Math.round(netto * 120) / 100) < 0.03;
        await admin.from("angebote").update({ status: passt ? "angelegt" : "laeuft", nummer: passt ? nr : null, sevdesk_id: oid, updated_at: new Date().toISOString() }).eq("id", z.id);
        if (!passt) throw new Klar(`Die Summe in sevDesk (${sn} € netto) passt nicht zum CRM (${netto} € netto). Es wurde nichts verschickt. Bitte Angebot ${nr} in sevDesk ansehen.`, 502);
        return json({ id: z.id, nummer: nr, am: new Date().toISOString() });
      } catch (e) {
        if (!gesendet) await admin.from("angebote").update({ status: "fehler", updated_at: new Date().toISOString() }).eq("id", z.id);
        throw e;
      }
    }

    if (b.action === "senden" || b.action === "test") {
      const test = b.action === "test", betreff = txt(b.betreff, 200).replace(/[\r\n]+/g, " "), text = txt(b.text, 6000), pdf = String(b.pdf ?? "");
      if (!betreff || !text) throw new Klar("Betreff und Text dürfen nicht leer sein.");
      if (!pdf.startsWith("JVBERi0") || pdf.length > 7e6 || !/^[A-Za-z0-9+/]+=*$/.test(pdf)) throw new Klar("Das PDF fehlt oder ist zu groß.");
      if (test && !meine) throw new Klar("Für dich ist keine echte E-Mail-Adresse hinterlegt.");
      const an = test ? meine! : txt(b.an, 200);
      if (!mailOk(an)) throw new Klar("Die E-Mail-Adresse stimmt nicht.");
      let z: J = null;
      if (!test) {
        z = (await admin.from("angebote").select("*").eq("id", txt(b.id, 60)).maybeSingle()).data;
        if (!z?.nummer) throw new Klar("Dieses Angebot ist noch nicht in sevDesk angelegt.", 409);
        if (z.status === "verschickt" && b.nochmal !== true) return json({ an: z.empfaenger, am: z.verschickt_am, nummer: z.nummer, sevdesk_ok: z.sevdesk_ok, schon: true });
      }
      const key = Deno.env.get("RESEND_API_KEY");
      if (!key) throw new Klar("Der E-Mail-Versand ist nicht eingerichtet.", 503);
      const dom = (Deno.env.get("RESEND_FROM") ?? "cockpit@wemedia.at").match(/@([a-z0-9.-]+)/i)?.[1] ?? "wemedia.at", wer = String(ich.name ?? "").replace(/["<>\r\n]/g, "").trim();
      const html = rahmen(text.split(/\n{2,}/).map((a) => `<p style="margin:0 0 16px">${esc(a).replace(/\n/g, "<br>")}</p>`).join(""), "").replace(/ <span[^>]*>Cockpit<\/span>/, "");
      const name = (z ? `Angebot ${z.nummer} WEMEDIA` : "Angebot Entwurf").replace(/[^\p{L}\d ._-]+/gu, "-") + ".pdf";
      const am = new Date().toISOString();
      if (z) { const { error } = await admin.storage.from("vertraege").upload(`angebote/${z.id}.pdf`, Uint8Array.from(atob(pdf), (c) => c.charCodeAt(0)), { contentType: "application/pdf", upsert: true }); if (error) console.error("pdf", error.message); }
      const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": test ? "ang-test-" + crypto.randomUUID() : `ang-${z.id}-${b.nochmal === true ? crypto.randomUUID() : "1"}` },
        body: JSON.stringify({ from: `${wer ? wer + " · " : ""}WEMEDIA <angebot@${dom}>`, to: [an], ...(meine ? { reply_to: meine } : {}), ...(!test && meine && klein(meine) !== klein(an) ? { bcc: [meine] } : {}), subject: (test ? "Test: " : "") + betreff, text, html, attachments: [{ filename: name, content: pdf }] }) });
      if (!r.ok) { console.error("resend", r.status, (await r.text()).slice(0, 400)); throw new Klar("Die E-Mail konnte nicht verschickt werden. Das Angebot ist gespeichert, bitte nochmal versuchen.", 502); }
      if (test) return json({ an, am });
      // In sevDesk als verschickt markieren; klappt das nicht, ist die E-Mail trotzdem draußen
      const ok = z.sevdesk_ok || await sd("PUT", `/Order/${encodeURIComponent(z.sevdesk_id)}/sendBy`, { sendType: "VM", sendDraft: false }).then(() => true).catch(() => false);
      const { error } = await admin.from("angebote").update({ status: "verschickt", empfaenger: an, verschickt_am: am, verschickt_von: wer, sevdesk_ok: ok, pdf: `angebote/${z.id}.pdf`, updated_at: am }).eq("id", z.id);
      if (error) console.error("angebote", error.message);
      return json({ an, am, nummer: z.nummer, sevdesk_ok: ok });
    }
    return json({ error: "Unbekannte Aktion" }, 400);
  } catch (e) {
    if (e instanceof Klar) return json({ error: e.message }, e.status);
    console.error("angebot", (e as Error).message);
    return json({ error: /timeout|timed out|aborted/i.test((e as Error).message) ? "sevDesk antwortet gerade nicht. Bitte in ein paar Minuten nochmal versuchen." : "Da ist etwas schiefgegangen. Bitte nochmal versuchen." }, 500);
  }
});
