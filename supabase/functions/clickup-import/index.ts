// WEMEDIA clickup-import: Daten aus ClickUp ins Cockpit übernehmen (einmaliger Umzug, nur für Claude).
// Auth: Ticket aus agent_tickets mit purpose 'clickup-import' (per SQL angelegt, läuft ab) im Feld „ticket“. Ohne Ticket passiert nichts.
//   {action:"profil", rows:[{client_id, name?, client?, brand?, intern?}]}
//      client/brand werden in data hineingemischt (vorher Sicherung in geloescht_sicherung), intern ersetzt client_intern.data
//   {action:"kampagnen", rows:[{id,client_id,status,data}]}  → anlegen, vorhandene bleiben unberührt
import { createClient } from "npm:@supabase/supabase-js@2.49.1";
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });
type Row = { client_id: number; name?: string; client?: Record<string, unknown>; brand?: Record<string, unknown>; intern?: Record<string, unknown> };
Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "POST" }, 405);
  try {
    const b = await req.json();
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const t = String(b.ticket ?? "");
    if (t.length < 32) return json({ error: "Nicht berechtigt" }, 401);
    const { data: tk } = await sb.from("agent_tickets").select("token").eq("token", t).eq("purpose", "clickup-import").gt("expires_at", new Date().toISOString()).maybeSingle();
    if (!tk) return json({ error: "Ticket ungültig oder abgelaufen" }, 401);
    const now = new Date().toISOString();
    if (b.action === "profil") {
      const out: string[] = [];
      for (const r of (b.rows ?? []) as Row[]) {
        const { data: c } = await sb.from("clients").select("*").eq("id", r.client_id).maybeSingle();
        if (!c) { out.push(`${r.client_id}: Kunde fehlt`); continue; }
        const { data: br } = await sb.from("brands").select("*").eq("client_id", r.client_id).maybeSingle();
        const sich = [{ kunde_id: c.id, kunde: c.name, tabelle: "clients", zeile: c }];
        if (br) sich.push({ kunde_id: c.id, kunde: c.name, tabelle: "brands", zeile: br });
        const s = await sb.from("geloescht_sicherung").insert(sich);
        if (s.error) return json({ error: s.error.message, out }, 500);
        const errs = [];
        if (r.client || r.name) errs.push((await sb.from("clients").update({ name: r.name ?? c.name, data: { ...c.data, ...(r.client ?? {}) }, updated_at: now }).eq("id", c.id)).error);
        if (r.brand && br) errs.push((await sb.from("brands").update({ data: { ...br.data, ...r.brand }, updated_at: now }).eq("client_id", c.id)).error);
        if (r.intern) errs.push((await sb.from("client_intern").upsert({ client_id: c.id, data: r.intern, updated_at: now })).error);
        out.push(`${r.name ?? c.name}: ${errs.filter(Boolean).map((e) => e!.message).join(", ") || "ok"}`);
      }
      return json({ ok: true, out });
    }
    if (b.action === "kampagnen") {
      const { data, error } = await sb.from("campaigns").upsert(b.rows ?? [], { onConflict: "id", ignoreDuplicates: true }).select("id");
      return error ? json({ error: error.message }, 500) : json({ ok: true, neu: data?.length });
    }
    return json({ error: "Unbekannte Aktion" }, 400);
  } catch (e) { return json({ error: String((e as Error).message ?? e) }, 500); }
});
