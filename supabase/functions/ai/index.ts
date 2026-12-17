import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

// الذكاء الاصطناعي في المنصات عبر Claude API.
// المفتاح في أسرار Supabase باسم ANTHROPIC_API_KEY ولا يصل إلى المتصفح أبداً.
// الطلب: { input: "نص" | [{role, content}], tier: "default" | "complex" }
// الرد: نص يُبث تدريجياً (text/plain)
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const MODELS: Record<string, { model: string; max: number }> = {
  default: { model: Deno.env.get("AI_MODEL_DEFAULT") || "claude-sonnet-5-5", max: 4096 },
  complex: { model: Deno.env.get("AI_MODEL_COMPLEX") || "claude-opus-5-5", max: 8192 },
};
const err = (m: string, s: number) =>
  new Response(JSON.stringify({ error: m }), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return err("POST فقط", 405);

  // لا يستخدمه إلا عضو له بوابة واحدة على الأقل
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const { data: who } = await admin.auth.getUser(token);
  if (!who?.user) return err("سجّل الدخول أولاً", 401);
  const { data: me } = await admin.from("members").select("role,portals").eq("user_id", who.user.id).maybeSingle();
  if (!me || !(me.portals || []).length) return err("لا صلاحية", 403);

  const key = Deno.env.get("ANTHROPIC_API_KEY");
  if (!key) return err("لم يُضَف مفتاح Claude API بعد", 503);

  let body: { input?: unknown; tier?: string };
  try { body = await req.json(); } catch { return err("طلب غير صالح", 400); }
  const cfg = MODELS[body.tier === "complex" ? "complex" : "default"];
  let messages: { role: string; content: unknown }[];
  if (typeof body.input === "string") messages = [{ role: "user", content: body.input }];
  else if (Array.isArray(body.input)) {
    messages = body.input
      .filter((m: any) => m && (m.role === "user" || m.role === "assistant") && m.content)
      .map((m: any) => ({ role: m.role, content: m.content }));
  } else return err("لا يوجد نص", 400);
  if (!messages.length) return err("لا يوجد نص", 400);
  if (JSON.stringify(messages).length > 400_000) return err("النص أطول من المسموح", 413);

  const up = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: cfg.model, max_tokens: cfg.max, stream: true, messages }),
  });
  if (!up.ok || !up.body) {
    const t = await up.text().catch(() => "");
    console.error("anthropic_error", up.status, cfg.model, t.slice(0, 500));
    return err("تعذّر الاتصال بـ Claude: " + up.status + " " + t.slice(0, 300), 502);
  }

  // نحوّل أحداث SSE إلى نص خام يُبث تدريجياً
  const enc = new TextEncoder(), dec = new TextDecoder();
  const stream = new ReadableStream({
    async start(ctrl) {
      const rd = up.body!.getReader(); let buf = "";
      try {
        while (true) {
          const { value, done } = await rd.read(); if (done) break;
          buf += dec.decode(value, { stream: true });
          let i;
          while ((i = buf.indexOf("\n")) >= 0) {
            const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
            if (!line.startsWith("data:")) continue;
            try {
              const ev = JSON.parse(line.slice(5));
              if (ev.type === "content_block_delta" && ev.delta?.type === "text_delta") ctrl.enqueue(enc.encode(ev.delta.text));
            } catch { /* سطر ناقص */ }
          }
        }
      } finally { ctrl.close(); }
    },
  });
  return new Response(stream, { headers: { ...cors, "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-cache" } });
});
