// Supabase Edge Function: send-outbox  — STATUS: written, NOT deployed, NOT live-tested.
// Delivers queued rows from public.outbox through Zoho Mail and the WhatsApp Business Platform (Cloud API).
// Only rows with status='queued' exist for LIVE data when Administration › Notifications has the channel switched on;
// demo/test rows are always 'simulated' and are never touched here.
//
// Required secrets (set with `supabase secrets set`, never in the repo or chat):
//   ZOHO_CLIENT_ID, ZOHO_CLIENT_SECRET, ZOHO_REFRESH_TOKEN, ZOHO_ACCOUNT_ID, ZOHO_FROM, ZOHO_DC (e.g. "in" for zoho.in)
//   WA_PHONE_NUMBER_ID, WA_TOKEN, WA_TEMPLATE_LANG (e.g. "en"), WA_TEMPLATE_GENERIC (approved utility template with one body variable)
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (provided by the platform)
// Schedule: pg_cron + pg_net every minute -> POST /functions/v1/send-outbox (see README).
import { createClient } from "npm:@supabase/supabase-js@2";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const MAX_ATTEMPTS = 5;

async function zohoToken(): Promise<string> {
  const dc = Deno.env.get("ZOHO_DC") ?? "in";
  const p = new URLSearchParams({ refresh_token: Deno.env.get("ZOHO_REFRESH_TOKEN")!, client_id: Deno.env.get("ZOHO_CLIENT_ID")!, client_secret: Deno.env.get("ZOHO_CLIENT_SECRET")!, grant_type: "refresh_token" });
  const r = await fetch(`https://accounts.zoho.${dc}/oauth/v2/token?${p}`, { method: "POST" });
  const j = await r.json(); if (!j.access_token) throw new Error("Zoho token: " + JSON.stringify(j)); return j.access_token;
}
async function sendZoho(token: string, to: string, subject: string, body: string) {
  const dc = Deno.env.get("ZOHO_DC") ?? "in";
  const r = await fetch(`https://mail.zoho.${dc}/api/accounts/${Deno.env.get("ZOHO_ACCOUNT_ID")}/messages`, {
    method: "POST", headers: { Authorization: `Zoho-oauthtoken ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ fromAddress: Deno.env.get("ZOHO_FROM"), toAddress: to, subject, content: body, mailFormat: "plaintext" }) }); // no ccAddress — escalations never CC
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(`Zoho ${r.status}: ${JSON.stringify(j).slice(0, 300)}`), { transient: r.status >= 500 || r.status === 429 });
  return j?.data?.messageId ?? null;
}
async function sendWhatsApp(to: string, body: string) {
  // Proactive business-initiated messages must use an approved template; body text is passed as the template variable.
  const r = await fetch(`https://graph.facebook.com/v21.0/${Deno.env.get("WA_PHONE_NUMBER_ID")}/messages`, {
    method: "POST", headers: { Authorization: `Bearer ${Deno.env.get("WA_TOKEN")}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", to: to.replace(/^\+/, ""), type: "template",
      template: { name: Deno.env.get("WA_TEMPLATE_GENERIC"), language: { code: Deno.env.get("WA_TEMPLATE_LANG") ?? "en" },
        components: [{ type: "body", parameters: [{ type: "text", text: body.slice(0, 1000) }] }] } }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(`WhatsApp ${r.status}: ${JSON.stringify(j).slice(0, 300)}`), { transient: r.status >= 500 || r.status === 429 });
  return j?.messages?.[0]?.id ?? null;
}

Deno.serve(async () => {
  // claim a batch atomically (status queued -> sending) so parallel runs never double-send
  const { data: rows, error } = await db.rpc("ct_outbox_claim", { p_limit: 50 });
  if (error) return new Response(error.message, { status: 500 });
  let zt: string | null = null; const out: unknown[] = [];
  for (const o of rows ?? []) {
    try {
      let id: string | null = null;
      if (o.channel === "email") { zt ??= await zohoToken(); id = await sendZoho(zt, o.recipient_addr, o.subject ?? "Motion Control Tower", o.body); }
      else if (o.channel === "whatsapp") id = await sendWhatsApp(o.recipient_addr, o.body);
      await db.from("outbox").update({ status: "sent", provider_message_id: id, sent_at: new Date().toISOString(), last_error: null }).eq("id", o.id);
      out.push({ id: o.id, ok: true });
    } catch (e) {
      const transient = (e as { transient?: boolean }).transient && o.attempts + 1 < MAX_ATTEMPTS;
      await db.from("outbox").update({ status: transient ? "queued" : "failed", attempts: o.attempts + 1, last_error: String((e as Error).message).slice(0, 500) }).eq("id", o.id);
      out.push({ id: o.id, ok: false, retry: transient });
    }
  }
  return Response.json({ processed: out.length, out });
});
