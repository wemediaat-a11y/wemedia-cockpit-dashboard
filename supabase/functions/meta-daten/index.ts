// WEMEDIA meta-daten: holt echte Zahlen aus Meta für alle Kunden (nur lesend) und legt sie in meta_konten, meta_kampagnen und meta_tage ab.
// Aufruf: pg_cron (Ticket aus agent_tickets, purpose 'meta-daten') dreimal täglich oder ein angemeldetes Team-Mitglied („Jetzt abrufen“).
//   {status:true} → nur zeigen, ob der Zugang hinterlegt ist.  {} → abrufen (für Team-Mitglieder höchstens alle 10 Minuten)
// Secret: META_ACCESS_TOKEN = Token des Systemnutzers „Wemedia API“ im Portfolio Wemedia. (ads_read, pages_show_list, pages_read_engagement, instagram_basic, business_management)
// Der Token steht nur im Header, nie in Adressen, Antworten oder der Datenbank.
import { createClient } from "npm:@supabase/supabase-js@2.49.1";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
const BASE = `https://graph.facebook.com/${Deno.env.get("META_GRAPH_VERSION") ?? "v26.0"}`;
// deno-lint-ignore no-explicit-any
type J = any;

function lesbar(e: J) {
  const c = e?.code ?? 0, roh = String(e?.error_user_msg || e?.message || "Unbekannter Fehler").replace(/\s+/g, " ").slice(0, 200);
  if (/appsecret_proof/i.test(roh)) return "Die Meta-App verlangt den App-Geheimcode – in der App unter Einstellungen → Erweitert ausschalten.";
  if (c === 190 || c === 102) return "Der Meta-Zugang ist ungültig oder abgelaufen – bitte neuen Token hinterlegen.";
  if (c === 10 || (c >= 200 && c < 300)) return `Meta verweigert den Zugriff, eine Berechtigung fehlt. (${roh})`;
  if ([4, 17, 32, 613].includes(c) || (c >= 80000 && c < 80100)) return "Meta bremst gerade die Abfragen, der nächste Abruf holt es nach.";
  return `Meta meldet: ${roh}`;
}
async function graph(pfad: string, p: Record<string, string>, token: string): Promise<J> {
  const u = new URL(`${BASE}/${pfad}`);
  for (const [k, v] of Object.entries(p)) u.searchParams.set(k, v);
  const r = await fetch(u, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(25_000) });
  const j = await r.json().catch(() => ({ error: { message: `Antwort ${r.status}` } }));
  if (j?.error) throw new Error(lesbar(j.error));
  return j;
}
// alle Seiten einer Liste; mit dem after-Zeiger statt paging.next (dort stünde der Token in der Adresse)
async function liste(pfad: string, p: Record<string, string>, token: string, max = 30): Promise<J[]> {
  const out: J[] = []; let after = "";
  for (let i = 0; i < max; i++) {
    const j = await graph(pfad, after ? { ...p, after } : p, token);
    out.push(...(j.data ?? []));
    after = j.paging?.next ? j.paging?.cursors?.after ?? "" : "";
    if (!after) break;
  }
  return out;
}

// Zuordnung Konto/Seite → Kunde beim ersten Fund; danach zählt, was in meta_konten steht (vom Admin änderbar)
const ZU: [RegExp, string][] = [
  [/airffect/i, "Airffect"], [/best\s*(west\s*)?car\s*wash/i, "Best Car Wash"], [/car[\s-]*rep/i, "Car-Rep"], [/galaxy|haasmann/i, "Galaxy Fitness"],
  [/das\s*kraftwerk/i, "Das Kraftwerk"], [/citylife/i, "Citylife Fitness"], [/afgm/i, "AFGM"], [/mayduna/i, "Mayduna"], [/yuma/i, "Yuma"],
  [/m[\s-]?fitness/i, "M-Fitness"], [/elite\s*fitness/i, "Elite Fitness"], [/ferrocom/i, "Ferrocom"], [/wemedia/i, "Wemedia"],
];
const ERG: [RegExp, string, string[]][] = [
  [/LEAD/, "Leads", ["lead", "onsite_conversion.lead_grouped", "offsite_conversion.fb_pixel_lead", "leadgen_grouped"]],
  [/TRAFFIC|LINK_CLICKS/, "Link-Klicks", ["link_click"]],
  [/ENGAGEMENT/, "Interaktionen", ["post_engagement"]],
  [/VIDEO/, "Videoaufrufe", ["video_thruplay_watched_actions", "video_view"]],
  [/SALES|CONVERSIONS/, "Käufe", ["omni_purchase", "purchase", "offsite_conversion.fb_pixel_purchase"]],
];
// Worauf die Anzeigengruppen wirklich optimieren (z. B. Kampagnenziel „Umsatz“, gezählt wird aber „Kaufvorgang starten“) – geht vor ERG
const EV: Record<string, [string, string[]]> = {
  PURCHASE: ["Käufe", ERG[4][2]],
  INITIATED_CHECKOUT: ["Kaufvorgänge gestartet", ["omni_initiated_checkout", "initiate_checkout", "offsite_conversion.fb_pixel_initiate_checkout"]],
  ADD_TO_CART: ["In den Warenkorb", ["omni_add_to_cart", "add_to_cart", "offsite_conversion.fb_pixel_add_to_cart"]],
  LEAD: ["Leads", ERG[0][2]],
  COMPLETE_REGISTRATION: ["Registrierungen", ["omni_complete_registration", "complete_registration", "offsite_conversion.fb_pixel_complete_registration"]],
  CONTENT_VIEW: ["Inhaltsaufrufe", ["omni_view_content", "view_content", "offsite_conversion.fb_pixel_view_content"]],
  CONTACT: ["Kontakte", ["contact_total", "contact_website", "offsite_conversion.fb_pixel_contact"]],
  SCHEDULE: ["Termine", ["schedule_total", "schedule_website", "offsite_conversion.fb_pixel_schedule"]],
  SUBMIT_APPLICATION: ["Bewerbungen", ["submit_application_total", "submit_application_website", "offsite_conversion.fb_pixel_submit_application"]],
  SUBSCRIBE: ["Abos", ["subscribe_total", "subscribe_website", "offsite_conversion.fb_pixel_subscribe"]],
  START_TRIAL: ["Probezeiten", ["start_trial_total", "start_trial_website", "offsite_conversion.fb_pixel_start_trial"]],
};
const OPT: Record<string, [string, string[]]> = {
  LINK_CLICKS: ["Link-Klicks", ["link_click"]], LANDING_PAGE_VIEWS: ["Seitenaufrufe", ["omni_landing_page_view", "landing_page_view"]],
  LEAD_GENERATION: ["Leads", ERG[0][2]], QUALITY_LEAD: ["Leads", ERG[0][2]], POST_ENGAGEMENT: ["Interaktionen", ["post_engagement"]], THRUPLAY: ["Videoaufrufe", ERG[3][2]],
};
function zielVon(a: J): [string, string[]] | null {
  const o = a.promoted_object ?? {};
  if (o.custom_conversion_id) return ["Conversions", [`offsite_conversion.custom.${o.custom_conversion_id}`]];
  if (OPT[a.optimization_goal]) return OPT[a.optimization_goal];
  if (o.custom_event_type === "OTHER" && o.custom_event_str) return [String(o.custom_event_str).slice(0, 40), [`offsite_conversion.fb_pixel_custom.${o.custom_event_str}`, "offsite_conversion.fb_pixel_custom"]];
  return EV[o.custom_event_type] ?? null;
}
const ergebnis = (r: J, ziel?: [string, string[]] | null): [number, string] => {
  const std = ERG.find((x) => x[0].test(r.objective ?? "")) ?? ERG[1], e = ziel ? [null, ziel[0], ziel[1]] as unknown as typeof std : std;
  return [(r.actions ?? []).reduce((n: number, a: J) => (e[2].includes(a.action_type) ? Math.max(n, +a.value || 0) : n), 0), e[1]];
};
const tagVor = (n: number) => new Date(Date.now() - n * 864e5).toLocaleDateString("sv-SE", { timeZone: "Europe/Vienna" });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Nur POST" }, 405);
  try {
    const b = await req.json().catch(() => ({}));
    const url = Deno.env.get("SUPABASE_URL")!, sb = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const t = String(b.ticket ?? ""); let cron = false;
    if (t.length >= 32) {
      const { data } = await sb.from("agent_tickets").select("token").eq("token", t).eq("purpose", "meta-daten").gt("expires_at", new Date().toISOString()).maybeSingle();
      cron = !!data;
    }
    if (!cron) {
      const { data: { user } } = await sb.auth.getUser((req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, ""));
      if (!user) return json({ error: "Nicht berechtigt" }, 401);
      const { data: me } = await sb.from("profiles").select("role").eq("id", user.id).maybeSingle();
      if (!me || me.role === "kunde") return json({ error: "Nur fürs Team" }, 403);
    }
    const token = (Deno.env.get("META_ACCESS_TOKEN") ?? "").trim();
    if (b.status) return json({ zugang: !!token });
    if (!token) return json({ zugang: false, error: "Der Meta-Zugang ist noch nicht hinterlegt." });

    const { data: alt } = await sb.from("meta_konten").select("id,client_id,stand");
    const bekannt = new Map((alt ?? []).map((k) => [k.id, k]));
    const letzter = Math.max(0, ...(alt ?? []).map((k) => +new Date(k.stand ?? 0)));
    if (!cron && Date.now() - letzter < 10 * 60_000) return json({ zugang: true, ok: true, frisch: true });

    const { data: kunden } = await sb.from("clients").select("id,name");
    const kunde = (n: string) => { const z = ZU.find((x) => x[0].test(n)); return z ? kunden?.find((k) => k.name === z[1])?.id ?? null : null; };
    const merken = async (id: string, art: string, name: string) => {
      const r = bekannt.has(id) ? await sb.from("meta_konten").update({ name }).eq("id", id) : await sb.from("meta_konten").insert({ id, art, name, client_id: kunde(name) });
      if (r.error) throw r.error;
      return bekannt.has(id) ? bekannt.get(id)!.client_id : kunde(name);
    };
    const fertig = async (id: string, fehler: string | null, data?: J) => { await sb.from("meta_konten").update({ fehler, ...(fehler ? {} : { stand: new Date().toISOString() }), ...(data ? { data } : {}) }).eq("id", id); };

    const [konten, seiten] = await Promise.all([
      liste("me/adaccounts", { fields: "id,name", limit: "100" }, token),
      liste("me/accounts", { fields: "id,name,followers_count,instagram_business_account{id,username,followers_count,media_count}", limit: "50" }, token),
    ]);
    const jobs: (() => Promise<void>)[] = [];
    let ok = 0; const fehler: string[] = [];
    for (const k of konten) jobs.push(async () => {
      const cid = await merken(k.id, "werbekonto", k.name); if (!cid) return; // fremde Konten nur auflisten, nichts abrufen
      try {
        // beim ersten Mal 90 Tage, danach die letzten 10 (Meta rechnet Ergebnisse einige Tage nach)
        const tage = bekannt.get(k.id)?.stand ? 10 : 90;
        const [ka, ins] = [await liste(`${k.id}/campaigns`, { fields: "id,name,effective_status,objective", limit: "200" }, token),
          await liste(`${k.id}/insights`, { level: "campaign", time_increment: "1", time_range: JSON.stringify({ since: tagVor(tage - 1), until: tagVor(0) }), fields: "campaign_id,campaign_name,objective,spend,impressions,inline_link_clicks,actions", limit: "300" }, token)];
        // Ziel je Kampagne; laufende Anzeigengruppen gehen vor pausierten. Klappt das nicht, gilt das Kampagnenziel.
        const Z = new Map<string, [string, string[]]>();
        const gr = await liste(`${k.id}/adsets`, { fields: "campaign_id,effective_status,optimization_goal,promoted_object", limit: "200" }, token).catch(() => []);
        for (const a of gr.sort((x, y) => +(y.effective_status === "ACTIVE") - +(x.effective_status === "ACTIVE"))) { const z = zielVon(a); if (z && !Z.has(a.campaign_id)) Z.set(a.campaign_id, z); }
        const K = new Map<string, J>();
        for (const r of ins) K.set(r.campaign_id, { id: r.campaign_id, konto_id: k.id, name: r.campaign_name ?? "", status: "ARCHIVED", ziel: r.objective ?? "" });
        for (const c of ka) K.set(c.id, { id: c.id, konto_id: k.id, name: c.name ?? "", status: c.effective_status ?? "", ziel: c.objective ?? "" });
        const kz = [...K.values()].map((x) => ({ ...x, updated_at: new Date().toISOString() }));
        const tz = ins.map((r) => { const [n, a] = ergebnis(r, Z.get(r.campaign_id)); return { konto_id: k.id, kampagne_id: r.campaign_id, tag: r.date_start, ausgaben: +r.spend || 0, impressionen: +r.impressions || 0, klicks: +r.inline_link_clicks || 0, ergebnisse: n, ergebnis_art: a }; });
        if (kz.length) { const r = await sb.from("meta_kampagnen").upsert(kz); if (r.error) throw r.error; }
        for (let i = 0; i < tz.length; i += 500) { const r = await sb.from("meta_tage").upsert(tz.slice(i, i + 500)); if (r.error) throw r.error; }
        await fertig(k.id, null); ok++;
      } catch (e) { const m = (e as Error).message ?? String(e); fehler.push(`${k.name}: ${m}`); await fertig(k.id, m); }
    });
    for (const s of seiten) jobs.push(async () => {
      const cid = await merken(s.id, "seite", s.name); if (!cid) return;
      try {
        const ig = s.instagram_business_account; let posts: J[] = [], igFehler: string | null = null;
        // ohne instagram_basic bleiben wenigstens die Zahlen der Facebook-Seite
        if (ig?.id) try { posts = (await graph(`${ig.id}/media`, { fields: "id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count", limit: "12" }, token)).data ?? []; } catch (e) { igFehler = `Instagram: ${(e as Error).message}`; fehler.push(`${s.name}: ${igFehler}`); }
        const vorher = igFehler ? (await sb.from("meta_konten").select("data").eq("id", s.id).maybeSingle()).data?.data?.posts : null; // bei Fehlern die letzten Beiträge behalten
        await fertig(s.id, igFehler, {
          fb: s.followers_count ?? null, ig: ig ? { name: ig.username, follower: ig.followers_count, beitraege: ig.media_count } : null,
          posts: vorher ?? posts.map((p) => ({ id: p.id, text: String(p.caption ?? "").slice(0, 160), art: p.media_type, bild: p.thumbnail_url || p.media_url || "", link: p.permalink, am: p.timestamp, likes: p.like_count ?? 0, kommentare: p.comments_count ?? 0 })),
        });
        if (!igFehler) ok++;
      } catch (e) { const m = (e as Error).message ?? String(e); fehler.push(`${s.name}: ${m}`); await fertig(s.id, m); }
    });
    await Promise.all([0, 1, 2, 3].map(async () => { for (let j = jobs.shift(); j; j = jobs.shift()) await j().catch((e) => fehler.push(String(e?.message ?? e))); }));
    return json({ zugang: true, ok: true, geholt: ok, konten: konten.length, seiten: seiten.length, fehler });
  } catch (e) {
    return json({ error: (e as Error).message ?? String(e) }, 500);
  }
});
