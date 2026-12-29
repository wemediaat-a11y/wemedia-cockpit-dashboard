// WEMEDIA kunden-portal: Kunden-Fenster für Websites wie car-rep.at (WEUPGRADE).
// Die Kunden-Website ruft das serverseitig auf – mit ihrem eigenen Schlüssel im Header „x-portal-key“.
// Ein Schlüssel gehört zu genau einem Kunden; im Cockpit liegt nur der SHA-256-Hash (Tabelle portal_keys).
//
//   {action:"list"}                       → Beiträge (ab „Kundenfreigabe“) und Kampagnen (ab „Budget-Freigabe“) des Kunden
//   {action:"stand"}                      → kurzer Stempel; ändert er sich, gibt es Neues (zum Nachsehen alle paar Sekunden)
//   {action:"approve", id, text?, by}     → freigeben (Ball: fertig)
//   {action:"correct", id, text, by}      → Korrektur (Ball: Social Media)
//   {action:"comment", id, text, by}      → nur Kommentar, Status bleibt
//   {action:"camp_approve", id, budget, by}      → Mediabudget freigeben (budget = Betrag, den der Kunde gesehen hat)
//   {action:"camp_correct"|"camp_comment", id, text, by}
//   {action:"camp_creatives", id, seen, by}      → neue Werbemittel einer schon freigegebenen Kampagne freigeben
//   {action:"camp_change", id, ok, budget, by}   → vorgeschlagene Budget-Anpassung freigeben oder ablehnen
//   {action:"reports"}                    → Meta-Tageswerte je Kampagne (für Kunden-Dashboards ohne eigene Meta-Anbindung)
//
// Der Kunde sieht nie Entwürfe, Briefings, interne Kommentare oder Preise.
import { createClient } from "npm:@supabase/supabase-js@2.49.1";

// Browser-Zugriff nur für die eigene Freigabe-Seite (dashboard.wemedia.at/kunde); Kunden-Websites rufen serverseitig auf
const CORS = { "Access-Control-Allow-Origin": "https://dashboard.wemedia.at", "Access-Control-Allow-Headers": "content-type, x-portal-key", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" } });

const SICHTBAR = ["freigabe", "aenderung", "freigegeben", "geplant", "live"];
const K_SICHTBAR = ["freigabe", "aenderung", "freigegeben", "aktiv", "beendet"];
// deno-lint-ignore no-explicit-any
type J = any;
type Kommentar = { who: string; text: string; at: string; ts?: string; kunde?: boolean };

async function sha256(s: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const heute = () => new Date().toLocaleDateString("de-AT", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Vienna" });
const eur = (n: number) => new Intl.NumberFormat("de-AT", { style: "currency", currency: "EUR", maximumFractionDigits: n % 1 ? 2 : 0 }).format(n);
type Zeile = { id: number | string; status: string; updated_at: string };
const stempel = (p: Zeile[], k: Zeile[]) => sha256([p, k].map((l) => l.map((r) => `${r.id}:${r.status}:${r.updated_at}`).sort().join(",")).join("|"));
// Der Kunde sieht nur Kommentare, die für ihn sind: seine eigenen und Antworten des Teams mit „An Kunde:“
const fuerKunde = (l: unknown) => (Array.isArray(l) ? l : []).filter((k: Kommentar) => k.kunde || k.who === "Kunde" || /^an kunde:/i.test(k.text ?? "")).map((k: Kommentar) => ({ who: k.who, text: String(k.text ?? "").replace(/^an kunde:\s*/i, ""), at: k.at, ts: k.ts, kunde: !!k.kunde || k.who === "Kunde" }));
const dateien = (d: J): string[] => (Array.isArray(d?.creative) ? d.creative : []).filter((p: unknown) => typeof p === "string");
// Werbemittel, die nach der Freigabe dazugekommen sind (approval.cre = freigegebene Dateien)
const neueCre = (d: J, status: string) => ["freigegeben", "aktiv"].includes(status) ? dateien(d).filter((p) => !(d.approval?.cre ?? []).includes(p)) : [];
const text = (v: unknown, max = 4000) => String(v ?? "").trim().slice(0, max);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return json({ error: "Nur POST" }, 405);
  try {
    const key = req.headers.get("x-portal-key") ?? "";
    if (key.length < 32) return json({ error: "Kein gültiger Schlüssel" }, 401);
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: pk } = await admin.from("portal_keys").select("client_id").eq("key_hash", await sha256(key)).maybeSingle();
    if (!pk) return json({ error: "Kein gültiger Schlüssel" }, 401);
    const cid = Number(pk.client_id);
    admin.from("portal_keys").update({ last_used: new Date().toISOString() }).eq("key_hash", await sha256(key)).then(() => {});

    const body = await req.json().catch(() => ({}));
    const action = String(body.action ?? "list");

    if (action === "stand") {
      const [p, k] = await Promise.all([
        admin.from("posts").select("id,status,updated_at").eq("client_id", cid).in("status", SICHTBAR),
        admin.from("campaigns").select("id,status,updated_at").eq("client_id", cid).in("status", K_SICHTBAR),
      ]);
      if (p.error || k.error) return json({ error: (p.error ?? k.error)!.message }, 500);
      return json({ stand: await stempel(p.data, k.data) });
    }

    if (action === "list") {
      const [{ data: c }, { data: rows, error }, { data: kamp, error: kf }] = await Promise.all([
        admin.from("clients").select("name,data").eq("id", cid).maybeSingle(),
        admin.from("posts").select("id,status,data,updated_at").eq("client_id", cid).in("status", SICHTBAR),
        admin.from("campaigns").select("id,status,data,updated_at").eq("client_id", cid).in("status", K_SICHTBAR),
      ]);
      if (error || kf) return json({ error: (error ?? kf)!.message }, 500);
      const paths = [...(rows ?? []), ...(kamp ?? [])].flatMap((r) => (Array.isArray(r.data?.creative) ? r.data.creative : []).concat(Object.values(r.data?.vids ?? {})).filter((p: unknown) => typeof p === "string"));
      const urls: Record<string, string> = {};
      if (paths.length) {
        const { data: signed } = await admin.storage.from("brand-files").createSignedUrls(paths, 60 * 60 * 24);
        (signed ?? []).forEach((s, i) => { if (s.signedUrl) urls[paths[i]] = s.signedUrl; });
      }
      const posts = (rows ?? []).map((r) => {
        const d = r.data ?? {};
        const bilder = (Array.isArray(d.creative) ? d.creative : []).filter((p: string) => urls[p]);
        return {
          id: String(r.id),
          // ClickUp-Aufgabe, aus der der Beitrag stammt – damit eine Kunden-Website eigene Dateien (z. B. Reel-Videos) zuordnen kann
          ref: d.clickup || null,
          status: r.status,
          type: d.type ?? "Feed",
          pf: d.pf ?? "",
          title: d.title ?? "",
          caption: d.caption ?? "",
          date: d.date ?? null,
          time: d.time ?? null,
          images: bilder.map((p: string) => urls[p]),
          // gleiche Reihenfolge wie images: Ist der Eintrag gesetzt, ist das Bild nur das Titelbild dieses Videos
          videos: bilder.map((p: string) => urls[d.vids?.[p]] ?? null),
          comments: fuerKunde(d.comments),
          approval: d.approval ?? null,
          updated_at: r.updated_at,
        };
      });
      const camps = (kamp ?? []).map((r) => {
        const d = r.data ?? {}, neu = neueCre(d, r.status);
        return {
          id: String(r.id), status: r.status, name: d.name ?? "", goal: d.goal ?? "", pf: d.pf ?? "", start: d.start ?? null, end: d.end ?? null,
          budget: Number(d.budget) || 0, aud: d.aud ?? "", creatives: (Array.isArray(d.cre) ? d.cre : []).map(String),
          media: dateien(d).filter((p) => urls[p]).map((p) => ({ image: urls[p], video: urls[d.vids?.[p]] ?? null, neu: neu.includes(p) })),
          change: d.change ? { from: Number(d.change.from) || 0, budget: Number(d.change.budget) || 0, reason: String(d.change.reason ?? "") } : null,
          approval: d.approval ? { by: d.approval.by, at: d.approval.at, amount: d.approval.amount ?? null } : null,
          comments: fuerKunde(d.comments), updated_at: r.updated_at,
        };
      });
      return json({ client: { id: String(cid), name: c?.name ?? "", reportsFrom: c?.data?.metaAb || null }, posts, camps, stand: await stempel(rows ?? [], kamp ?? []) });
    }

    // Meta-Berichte für Kunden-Dashboards ohne eigene Meta-Anbindung: Tageswerte je Kampagne, höchstens 120 Tage, ab clients.data.metaAb
    if (action === "reports") {
      const seit = new Date(Date.now() - 120 * 864e5).toISOString().slice(0, 10), rows: J[] = [];
      for (let von = 0; von < 20000; von += 1000) {
        const { data, error } = await admin.from("meta_summen_tage").select("kampagne_id,tag,name,status,ausgaben,impressionen,klicks,ergebnisse,ergebnis_art").eq("client_id", cid).gte("tag", seit).order("tag").order("kampagne_id").range(von, von + 999);
        if (error) return json({ error: error.message }, 500);
        rows.push(...(data ?? []));
        if ((data ?? []).length < 1000) break;
      }
      const [{ data: konten }, { data: c }] = await Promise.all([
        admin.from("meta_konten").select("stand").eq("client_id", cid).eq("art", "werbekonto"),
        admin.from("clients").select("data").eq("id", cid).maybeSingle(),
      ]);
      const n = (v: unknown) => Number(v) || 0;
      return json({
        connected: !!konten?.length, from: c?.data?.metaAb || null, stand: (konten ?? []).map((k) => k.stand).filter(Boolean).sort().pop() ?? null,
        rows: rows.map((r) => ({ id: String(r.kampagne_id), day: r.tag, name: r.name ?? "", status: r.status ?? "", spend: n(r.ausgaben), impressions: n(r.impressionen), clicks: n(r.klicks), results: n(r.ergebnisse), kind: r.ergebnis_art ?? "" })),
      });
    }

    if (["camp_approve", "camp_correct", "camp_comment", "camp_change", "camp_creatives"].includes(action)) {
      const id = Number(body.id), by = text(body.by, 80) || "Kunde", t = text(body.text);
      if (!id) return json({ error: "Kampagne fehlt" }, 400);
      if (["camp_correct", "camp_comment"].includes(action) && !t) return json({ error: "Bitte einen Text eingeben." }, 400);
      const { data: row } = await admin.from("campaigns").select("id,status,data,updated_at").eq("id", id).eq("client_id", cid).maybeSingle();
      if (!row || !K_SICHTBAR.includes(row.status)) return json({ error: "Kampagne nicht gefunden" }, 404);
      const d: J = row.data ?? {}, comments: Kommentar[] = Array.isArray(d.comments) ? [...d.comments] : [], ts = new Date().toISOString();
      const tag = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Vienna" });
      const sag = (x: string) => comments.push({ who: by, text: x, at: heute(), ts, kunde: true });
      const patch: J = { ...d }; let status = row.status as string;
      const veraltet = () => json({ error: "Das Budget wurde gerade geändert – bitte neu laden und nochmal prüfen." }, 409);
      // Der Kunde gibt genau das frei, was er gesehen hat
      if (body.seen && ["camp_approve", "camp_creatives"].includes(action) && body.seen !== row.updated_at && status !== "freigegeben") return json({ error: "Die Kampagne wurde gerade geändert – bitte neu laden und nochmal prüfen." }, 409);
      if (action === "camp_creatives") {
        const neu = neueCre(d, status);
        if (!neu.length) return json({ ok: true, status });
        if (body.seen && body.seen !== row.updated_at) return json({ error: "Die Kampagne wurde gerade geändert – bitte neu laden und nochmal prüfen." }, 409);
        patch.approval = { ...(d.approval ?? {}), cre: dateien(d) }; sag(`${neu.length === 1 ? "Neues Werbemittel" : `${neu.length} neue Werbemittel`} freigegeben ✓`);
      } else if (action === "camp_approve") {
        if (status === "freigegeben") return json({ ok: true, status });
        if (status !== "freigabe") return json({ error: "Diese Kampagne wartet gerade nicht auf eine Freigabe." }, 409);
        const soll = Number(d.budget) || 0;
        if (!soll) return json({ error: "Für diese Kampagne ist noch kein Budget eingetragen." }, 409);
        if (Number(body.budget) !== soll) return veraltet();
        status = "freigegeben"; patch.approval = { by, at: tag, amount: soll, cre: dateien(d) }; sag(`${dateien(d).length ? "Werbemittel und " : ""}Mediabudget ${eur(soll)} freigegeben ✓`);
      } else if (action === "camp_change") {
        if (!d.change) return json({ error: "Diese Budget-Anpassung gibt es nicht mehr – bitte neu laden." }, 409);
        const neu = Number(d.change.budget) || 0;
        if (Number(body.budget) !== neu) return veraltet();
        if (body.ok === true) { patch.budget = neu; patch.approval = { ...(d.approval ?? {}), by, at: tag, amount: neu }; sag(`Budget-Anpassung auf ${eur(neu)} freigegeben ✓`); }
        else sag(`Budget-Anpassung abgelehnt, ${eur(Number(d.budget) || 0)} bleibt.${t ? ` ${t}` : ""}`);
        patch.change = null;
      } else if (action === "camp_correct" && status === "freigabe") { status = "aenderung"; delete patch.approval; sag(`Änderung: ${t}`); }
      else sag(t);
      Object.assign(patch, { status, comments, v: (Number(d.v) || 0) + 1 });
      const { data: upd, error } = await admin.from("campaigns").update({ status, data: patch, updated_at: ts }).eq("id", id).eq("updated_at", row.updated_at).select("id");
      if (error) return json({ error: error.message }, 500);
      if (!upd?.length) return json({ error: "Die Kampagne wurde gerade geändert – bitte neu laden." }, 409);
      await admin.from("events").insert({ type: `campaign.${status === row.status ? (action === "camp_change" ? "anpassung" : "kommentar") : status}`, client_id: cid, payload: { campaign: id, by, via: "kunden-portal" } });
      return json({ ok: true, status });
    }

    if (!["approve", "correct", "comment"].includes(action)) return json({ error: "Unbekannte Aktion" }, 400);
    const id = Number(body.id);
    const by = text(body.by, 80) || "Kunde";
    const t = text(body.text);
    if (!id) return json({ error: "Beitrag fehlt" }, 400);
    if ((action === "correct" || action === "comment") && !t) return json({ error: "Bitte einen Text eingeben." }, 400);

    const { data: row } = await admin.from("posts").select("id,status,data,updated_at").eq("id", id).eq("client_id", cid).maybeSingle();
    if (!row || !SICHTBAR.includes(row.status)) return json({ error: "Beitrag nicht gefunden" }, 404);
    const d = row.data ?? {};
    const comments: Kommentar[] = Array.isArray(d.comments) ? [...d.comments] : [];
    let status = row.status as string;
    const ts = new Date().toISOString();

    if (action === "approve") {
      if (!["freigabe", "aenderung"].includes(status)) return json({ ok: true, status });
      status = "freigegeben";
      comments.push({ who: by, text: t ? `Freigegeben: ${t}` : "Freigegeben ✓", at: heute(), ts, kunde: true });
    } else if (action === "correct" && status !== "live") {
      status = "aenderung";
      comments.push({ who: by, text: `Korrektur: ${t}`, at: heute(), ts, kunde: true });
    } else {
      // Kommentar – auch eine „Korrektur“ zu einem schon veröffentlichten Beitrag wird nur ein Kommentar
      comments.push({ who: by, text: t, at: heute(), ts, kunde: true });
    }
    const patch: Record<string, unknown> = { ...d, status, comments, v: (Number(d.v) || 0) + 1 };
    if (action === "approve") patch.approval = { by, at: ts.slice(0, 10) };
    if (status === "aenderung") delete patch.approval;

    // Nur schreiben, wenn sich der Beitrag seit dem Lesen nicht geändert hat
    const { data: upd, error } = await admin.from("posts").update({ status, data: patch, updated_at: new Date().toISOString() }).eq("id", id).eq("updated_at", row.updated_at).select("id");
    if (error) return json({ error: error.message }, 500);
    if (!upd?.length) return json({ error: "Der Beitrag wurde gerade geändert – bitte neu laden." }, 409);
    await admin.from("events").insert({ type: `post.${status === row.status ? "kommentar" : status}`, client_id: cid, payload: { post: id, by, via: "kunden-portal" } });
    return json({ ok: true, status });
  } catch (e) {
    return json({ error: String((e as Error).message ?? e) }, 500);
  }
});
