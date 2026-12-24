// مزامنة أودو ← منصة DAM Intelligence
// القراءة فقط من أودو (لا يكتب في أودو شيئاً). بيانات الدخول في أسرار Supabase:
// ODOO_URL, ODOO_DB, ODOO_LOGIN, ODOO_API_KEY — لا تُكتب في الكود أبداً.
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ODOO_URL = (Deno.env.get("ODOO_URL") || "").replace(/\/+$/, "");
const ODOO_DB = Deno.env.get("ODOO_DB") || "";
const ODOO_LOGIN = Deno.env.get("ODOO_LOGIN") || "";
const ODOO_KEY = Deno.env.get("ODOO_API_KEY") || "";

let rpcId = 0;
async function rpc(service: string, method: string, args: unknown[]) {
  const r = await fetch(ODOO_URL + "/jsonrpc", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", method: "call", id: ++rpcId, params: { service, method, args } }),
  });
  const j = await r.json();
  if (j.error) throw new Error((j.error.data && j.error.data.message) || j.error.message || "Odoo error");
  return j.result;
}
let UID: number | null = null;
async function kw(model: string, method: string, args: unknown[], kwargs: Record<string, unknown> = {}) {
  if (UID == null) {
    UID = await rpc("common", "authenticate", [ODOO_DB, ODOO_LOGIN, ODOO_KEY, {}]);
    if (!UID) throw new Error("تعذّر الدخول إلى أودو: تحقق من الأسرار");
  }
  return rpc("object", "execute_kw", [ODOO_DB, UID, ODOO_KEY, model, method, args,
    { context: { lang: "en_US", active_test: false }, ...kwargs }]);
}

const REV = ["income", "income_other"];
const COGS = ["expense_direct_cost"];
const OPEX = ["expense", "expense_depreciation"];

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    // التحقق من أن المستدعي مالك
    const token = (req.headers.get("Authorization") || "").replace("Bearer ", "");
    const admin = createClient(SB_URL, SERVICE);
    const { data: u } = await admin.auth.getUser(token);
    if (!u?.user) return json({ error: "غير مصرح" }, 401);
    const { data: m } = await admin.from("members").select("role,portals").eq("user_id", u.user.id).maybeSingle();
    if (!m || m.role !== "owner" || !(m.portals || []).includes("intel")) return json({ error: "للمالك فقط" }, 403);

    if (!ODOO_URL || !ODOO_DB || !ODOO_LOGIN || !ODOO_KEY) {
      await admin.from("docs").upsert({ portal: "intel", collection: "sync", id: "odoo",
        data: { status: "not_connected", at: new Date().toISOString() } });
      return json({ status: "not_connected", missing: ["ODOO_URL", "ODOO_DB", "ODOO_LOGIN", "ODOO_API_KEY"].filter((k) => !Deno.env.get(k)) });
    }

    const body = await req.json().catch(() => ({}));
    const action = body.action || "sync";

    const companies = await kw("res.company", "search_read", [[]], { fields: ["id", "name"] });
    if (action === "companies") {
      await admin.rpc("doc_merge", { p_portal: "intel", p_collection: "sync", p_id: "odoo",
        p_patch: { companies, status: "connected", at: new Date().toISOString() } });
      return json({ companies });
    }

    // ربط شركات أودو بكيانات المنصة
    const { data: ents } = await admin.from("docs").select("id,data").eq("portal", "intel").eq("collection", "entities");
    const byCo: Record<number, string> = {};
    (ents || []).forEach((e: any) => { if (e.data?.odoo_company_id) byCo[+e.data.odoo_company_id] = e.id; });

    const months = Math.min(Math.max(+body.months || 13, 1), 36);
    const start = new Date(); start.setUTCDate(1); start.setUTCMonth(start.getUTCMonth() - (months - 1));
    const startStr = start.toISOString().slice(0, 10);
    const allCo = companies.map((c: any) => c.id);

    // أنواع الحسابات
    const accTypes: Record<number, string> = {};
    const accs = await kw("account.account", "search_read", [[]], { fields: ["id", "account_type"], context: { lang: "en_US", allowed_company_ids: allCo } });
    accs.forEach((a: any) => (accTypes[a.id] = a.account_type));

    // الحركة الشهرية (قائمة الدخل)
    const grp = await kw("account.move.line", "read_group",
      [[["parent_state", "=", "posted"], ["date", ">=", startStr]], ["balance:sum"], ["company_id", "account_id", "date:month"]],
      { lazy: false, context: { lang: "en_US", allowed_company_ids: allCo } });

    const kpi: Record<string, any> = {};
    for (const g of grp) {
      const co = g.company_id?.[0]; const acc = g.account_id?.[0];
      const ent = byCo[co]; if (!ent || !acc) continue;
      const from = g.__range?.["date:month"]?.from || g.__range?.date?.from;
      if (!from) continue;
      const per = String(from).slice(0, 7);
      const k = ent + ":" + per;
      const row = (kpi[k] ||= { entity: ent, period: per, rev: 0, cogs: 0, opex: 0 });
      const t = accTypes[acc], b = +g.balance || 0;
      if (REV.includes(t)) row.rev += -b; else if (COGS.includes(t)) row.cogs += b; else if (OPEX.includes(t)) row.opex += b;
    }

    // الأرصدة الحالية (النقد والذمم)
    const bal = await kw("account.move.line", "read_group",
      [[["parent_state", "=", "posted"]], ["balance:sum"], ["company_id", "account_id"]],
      { lazy: false, context: { lang: "en_US", allowed_company_ids: allCo } });
    const cur = new Date().toISOString().slice(0, 7);
    for (const g of bal) {
      const ent = byCo[g.company_id?.[0]]; const t = accTypes[g.account_id?.[0]];
      if (!ent) continue;
      const k = ent + ":" + cur;
      const row = (kpi[k] ||= { entity: ent, period: cur, rev: 0, cogs: 0, opex: 0 });
      const b = +g.balance || 0;
      if (t === "asset_cash") row.cash = (row.cash || 0) + b;
      if (t === "asset_receivable") row.ar = (row.ar || 0) + b;
      if (t === "liability_payable") row.ap = (row.ap || 0) - b;
    }

    const now = new Date().toISOString();
    const rows = Object.entries(kpi).map(([id, r]: any) => {
      r.net = r.rev - r.cogs - r.opex;
      for (const f of ["rev", "cogs", "opex", "net", "cash", "ar", "ap"]) if (r[f] != null) r[f] = Math.round(r[f]);
      r.synced_at = now; r.source = "odoo";
      return { portal: "intel", collection: "kpi", id, data: r };
    });
    for (let i = 0; i < rows.length; i += 500) {
      const { error } = await admin.from("docs").upsert(rows.slice(i, i + 500));
      if (error) throw new Error(error.message);
    }
    const unmapped = companies.filter((c: any) => !byCo[c.id]);
    await admin.from("docs").upsert({ portal: "intel", collection: "sync", id: "odoo",
      data: { status: "ok", at: now, rows: rows.length, months, companies, unmapped } });
    return json({ status: "ok", rows: rows.length, unmapped });
  } catch (e) {
    const msg = String((e as Error).message || e).slice(0, 500);
    try {
      const admin = createClient(SB_URL, SERVICE);
      await admin.rpc("doc_merge", { p_portal: "intel", p_collection: "sync", p_id: "odoo",
        p_patch: { status: "error", error: msg, at: new Date().toISOString() } });
    } catch (_) { /* */ }
    return json({ status: "error", error: msg }, 500);
  }
});
