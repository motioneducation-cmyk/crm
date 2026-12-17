# Motion · Study Center Operations Control Tower (P11)

Live link: https://motioneducation-cmyk.github.io/crm/control-tower/

## Architecture
- **Front end**: static page on GitHub Pages (`index.html`, `css/`, `js/`). No secrets. The Supabase publishable key in `js/config.js` is public by design.
- **Back end**: Supabase project `motion-control-tower` (ref `namzpdkocxmgoxkqjizf`, Mumbai, free tier).
  All tables are locked (RLS on, no policies, no grants). The browser can only call the `ct_*` functions listed in `sql/07_seed_grants.sql`; each one checks the signed-in user and role on the server.
- **Scheduler**: `pg_cron` job `ct_tick` every 5 minutes → reminders, 11 AM digest (with catch-up), escalation resolution. Runs with every browser closed.
- **Datasets**: `demo` (120 fictional centers), `test` (import rehearsal), `live` (real data). Never mixed. Demo/test messages are always `simulated`.

## SQL files (run in order on a fresh project)
`01_schema` tables + settings · `02_sla` working-hour engine · `03_engine` identity, workflow, outbox · `04_api` browser RPCs · `05_escalation_scheduler` escalation, reminders, digest, tick · `06_admin_import` admin, sessions, import · `07_seed_grants` demo generator, grants, cron · `08_sender_claim` claim function for the sender.
After running, set `app_settings.sysadmin_emails` to the admin login emails.

## Messaging (not live yet)
`server/send-outbox/index.ts` is a Supabase Edge Function for Zoho Mail + WhatsApp Cloud API with retries, provider IDs and no-CC. It is **written but not deployed or tested** — it needs the organisation's Zoho OAuth details, a WhatsApp Business account with approved templates, and Ravindra's approval of any WhatsApp costs. After deploying, mark the channel `configured: true` in `app_settings.channels` only after a real test with approved recipients, then switch it live in Administration › Notifications.
Schedule it with pg_net: `select cron.schedule('ct_send','* * * * *', $$select net.http_post(url:='https://namzpdkocxmgoxkqjizf.supabase.co/functions/v1/send-outbox', headers:='{"Authorization":"Bearer <service key from Vault>"}'::jsonb)$$);`

## Verified SLA fixtures (no holiday)
Mon 12 PM → Mon 4 PM · Mon 3 PM → Tue 12 PM · Mon 5 PM → Tue 2 PM · Sat 5 PM → Mon 2 PM · Sun 12 PM → Mon 3 PM · Mon 6 PM → Tue 3 PM. 240 min = within SLA; 241 = Overdue; 300 = 5 Hours Pending; 420 = 1 Day Pending; 480 = 1 Day 1 Hour; 840 = 2 Days.
