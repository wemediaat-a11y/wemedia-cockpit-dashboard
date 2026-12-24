// WEMEDIA kunden-portal: Kunden-Fenster für Websites wie car-rep.at (WEUPGRADE).
// Die Kunden-Website ruft das serverseitig auf – mit ihrem eigenen Schlüssel im Header „x-portal-key“.
// Ein Schlüssel gehört zu genau einem Kunden; im Cockpit liegt nur der SHA-256-Hash (Tabelle portal_keys).
//
//   {action:"list"}                       → Beiträge, die beim Kunden sind oder waren (ab „Kundenfreigabe“)
//   {action:"approve", id, text?, by}     → freigeben (Ball: fertig)
//   {action:"correct", id, text, by}      → Korrektur (Ball: Social Media)
//   {action:"comment", id, text, by}      → nur Kommentar, Status bleibt
//
// Der Kunde sieht nie Entwürfe, Briefings, interne Kommentare oder Preise.
import { createClient } from "npm:@supabase/supabase-js@2.49.1";

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

const SICHTBAR = ["freigabe", "aenderung", "freigegeben", "geplant", "live"];
type Kommentar = { who: string; text: string; at: string; ts?: string; kunde?: boolean };

async function sha256(s: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const heute = () => new Date().toLocaleDateString("de-AT", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Vienna" });
const text = (v: unknown, max = 4000) => String(v ?? "").trim().slice(0, max);

Deno.serve(async (req) => {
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

    if (action === "list") {
      const [{ data: c }, { data: rows, error }] = await Promise.all([
        admin.from("clients").select("name,data").eq("id", cid).maybeSingle(),
        admin.from("posts").select("id,status,data,updated_at").eq("client_id", cid).in("status", SICHTBAR),
      ]);
      if (error) return json({ error: error.message }, 500);
      const paths = (rows ?? []).flatMap((r) => (Array.isArray(r.data?.creative) ? r.data.creative : []).filter((p: unknown) => typeof p === "string"));
      const urls: Record<string, string> = {};
      if (paths.length) {
        const { data: signed } = await admin.storage.from("brand-files").createSignedUrls(paths, 60 * 60 * 24);
        (signed ?? []).forEach((s, i) => { if (s.signedUrl) urls[paths[i]] = s.signedUrl; });
      }
      const posts = (rows ?? []).map((r) => {
        const d = r.data ?? {};
        return {
          id: String(r.id),
          // ClickUp-Aufgabe, aus der der Beitrag stammt – damit eine Kunden-Website eigene Dateien (z. B. Reel-Videos) zuordnen kann
          ref: d.clickup || null,
          status: r.status,
          type: d.type ?? "Feed",
          title: d.title ?? "",
          caption: d.caption ?? "",
          date: d.date ?? null,
          time: d.time ?? null,
          images: (Array.isArray(d.creative) ? d.creative : []).map((p: string) => urls[p]).filter(Boolean),
          // Kunde sieht nur Kommentare, die für ihn sind: seine eigenen und die Antworten des Teams im Fenster
          comments: (Array.isArray(d.comments) ? d.comments : []).filter((k: Kommentar) => k.kunde || k.who === "Kunde" || /^an kunde:/i.test(k.text ?? "")).map((k: Kommentar) => ({ who: k.who, text: String(k.text ?? "").replace(/^an kunde:\s*/i, ""), at: k.at, ts: k.ts, kunde: !!k.kunde || k.who === "Kunde" })),
          approval: d.approval ?? null,
          updated_at: r.updated_at,
        };
      });
      return json({ client: { id: String(cid), name: c?.name ?? "" }, posts });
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
