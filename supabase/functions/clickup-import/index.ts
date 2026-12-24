// WEMEDIA clickup-import: Redaktionspläne aus ClickUp ins Cockpit übernehmen (einmaliger Umzug, nur für Claude).
// Auth: Ticket aus agent_tickets mit purpose 'clickup-import' (per SQL angelegt, läuft ab) im Feld „ticket“.
//   {action:"posts", rows:[{id,client_id,status,data}]}  → legt Beiträge an; vorhandene (gleiche id oder gleiche ClickUp-Aufgabe) bleiben unberührt
//   {action:"image", client_id, post_id, index, b64}     → JPG als Gestaltung ablegen (nur zu einem importierten Beitrag)
//   {action:"creative", items:[{post_id, paths}]}        → Bilder am Beitrag eintragen, nur wenn dort noch keine sind
import { createClient } from "npm:@supabase/supabase-js@2.49.1";
const H = { "Content-Type": "application/json", "Access-Control-Allow-Origin": "https://app.clickup.com", "Access-Control-Allow-Headers": "content-type" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: H });
const ST = ["konzept", "intern", "freigabe", "aenderung", "freigegeben", "geplant", "live"];
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: H });
  if (req.method !== "POST") return json({ error: "POST" }, 405);
  try {
    const b = await req.json();
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const t = String(b.ticket ?? "");
    if (t.length < 32) return json({ error: "Nicht berechtigt" }, 401);
    const { data: tk } = await sb.from("agent_tickets").select("token").eq("token", t).eq("purpose", "clickup-import").gt("expires_at", new Date().toISOString()).maybeSingle();
    if (!tk) return json({ error: "Ticket ungültig oder abgelaufen" }, 401);
    if (b.action === "posts") {
      const rows = (b.rows ?? []) as { id: number; client_id: number; status: string; data: Record<string, unknown> }[];
      if (!rows.length || rows.length > 200 || rows.some((r) => !r.id || !r.client_id || !ST.includes(r.status) || !r.data?.clickup)) return json({ error: "Ungültige Zeilen" }, 400);
      const { data: ex, error: e1 } = await sb.from("posts").select("cu:data->>clickup").in("data->>clickup", rows.map((r) => String(r.data.clickup)));
      if (e1) return json({ error: e1.message }, 500);
      const have = new Set((ex ?? []).map((x) => x.cu));
      const neu = rows.filter((r) => !have.has(String(r.data.clickup)));
      if (neu.length) { const { error } = await sb.from("posts").insert(neu); if (error) return json({ error: error.message }, 500); }
      return json({ ok: true, neu: neu.length, vorhanden: rows.length - neu.length });
    }
    if (b.action === "image") {
      const { data: p } = await sb.from("posts").select("id").eq("id", Number(b.post_id)).eq("client_id", Number(b.client_id)).not("data->>clickup", "is", null).maybeSingle();
      if (!p) return json({ error: "Beitrag nicht gefunden" }, 404);
      const buf = Uint8Array.from(atob(String(b.b64 ?? "")), (c) => c.charCodeAt(0));
      if (buf[0] !== 0xff || buf[1] !== 0xd8 || buf.length > 8e6) return json({ error: "Nur JPG bis 8 MB" }, 400);
      const path = `${Number(b.client_id)}/creative/${p.id}-${String(Number(b.index) || 1).padStart(2, "0")}-cu.jpg`;
      const up = await sb.storage.from("brand-files").upload(path, buf, { contentType: "image/jpeg", upsert: true });
      return up.error ? json({ error: up.error.message }, 500) : json({ ok: true, path });
    }
    if (b.action === "creative") {
      let n = 0;
      for (const it of (b.items ?? []) as { post_id: number; paths: string[] }[]) {
        const { data: r } = await sb.from("posts").select("id,client_id,data,updated_at").eq("id", it.post_id).not("data->>clickup", "is", null).maybeSingle();
        if (!r || (r.data.creative ?? []).length || !it.paths.length || it.paths.some((x) => !x.startsWith(`${r.client_id}/creative/`))) continue;
        const { data: u, error } = await sb.from("posts").update({ data: { ...r.data, creative: it.paths, creativeAt: new Date().toISOString().slice(0, 10), v: (Number(r.data.v) || 0) + 1 }, updated_at: new Date().toISOString() }).eq("id", r.id).eq("updated_at", r.updated_at).select("id");
        if (error) return json({ error: error.message, n }, 500);
        n += u?.length ?? 0;
      }
      return json({ ok: true, n });
    }
    return json({ error: "Unbekannte Aktion" }, 400);
  } catch (e) { return json({ error: String((e as Error).message ?? e) }, 500); }
});
