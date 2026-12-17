import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

// إدارة المستخدمين من داخل البوابة: للمُلّاك فقط
// action: create  {email, password, name, role, portals}
// action: reset   {user_id, password}
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const ROLES = ["owner", "admin", "member", "viewer"];
const PORTALS = ["rasf", "dam", "arabat"];
const SECTORS = ["fin", "com", "bd", "ops", "opr", "str", "corp", "sht"];
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST فقط" }, 405);
  const url = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

  // من الطالب؟ يجب أن يكون مالكاً
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const { data: who, error: whoErr } = await admin.auth.getUser(token);
  if (whoErr || !who?.user) return json({ error: "سجّل الدخول أولاً" }, 401);
  const { data: me } = await admin.from("members").select("role").eq("user_id", who.user.id).maybeSingle();
  if (!me || me.role !== "owner") return json({ error: "للمالك فقط" }, 403);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "طلب غير صالح" }, 400); }
  const action = String(body.action || "");

  if (action === "create") {
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const name = String(body.name || "").trim();
    const role = String(body.role || "member");
    const portals = (Array.isArray(body.portals) ? body.portals : []).map(String).filter((p) => PORTALS.includes(p));
    const sector = SECTORS.includes(String(body.sector || "")) ? String(body.sector) : null;
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: "البريد غير صحيح" }, 400);
    if (password.length < 8) return json({ error: "كلمة المرور 8 أحرف على الأقل" }, 400);
    if (!ROLES.includes(role)) return json({ error: "دور غير صحيح" }, 400);

    // تُحفظ الصلاحية أولاً، فيطبّقها مشغّل إنشاء الحساب تلقائياً
    const inv = await admin.from("member_invites").upsert({ email, role, portals, sector }, { onConflict: "email" });
    if (inv.error) return json({ error: inv.error.message }, 500);

    const { data, error } = await admin.auth.admin.createUser({
      email, password, email_confirm: true, user_metadata: { name },
    });
    if (error) {
      const exists = /already|registered|exists/i.test(error.message);
      return json({ error: exists ? "لهذا البريد حساب من قبل، عدّل صلاحيته من الجدول" : error.message }, exists ? 409 : 500);
    }
    const uid = data.user!.id;
    await admin.from("members").upsert(
      { user_id: uid, email, name: name || email.split("@")[0], role, portals, sector },
      { onConflict: "user_id" },
    );
    return json({ ok: true, user_id: uid });
  }

  if (action === "reset") {
    const uid = String(body.user_id || "");
    const password = String(body.password || "");
    if (!uid) return json({ error: "المستخدم غير محدد" }, 400);
    if (password.length < 8) return json({ error: "كلمة المرور 8 أحرف على الأقل" }, 400);
    const { error } = await admin.auth.admin.updateUserById(uid, { password });
    if (error) return json({ error: error.message }, 500);
    return json({ ok: true });
  }

  return json({ error: "إجراء غير معروف" }, 400);
});
