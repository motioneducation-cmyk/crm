# Motion · Academic Year Readiness Tower (P11)

Formerly “Study Center Operations Control Tower”. The web address stays `/crm/control-tower/` so existing links keep working.

Live link: https://motioneducation-cmyk.github.io/crm/control-tower/

## Architecture
- **Front end**: static page on GitHub Pages (`index.html`, `css/`, `js/`). No secrets. The Supabase publishable key in `js/config.js` is public by design.
- **Back end**: Supabase project `motion-control-tower` (ref `namzpdkocxmgoxkqjizf`, Mumbai, free tier).
  All tables are locked (RLS on, no policies, no grants). The browser can only call the `ct_*` functions listed in `sql/07_seed_grants.sql`; each one checks the signed-in user and role on the server.
- **Scheduler**: `pg_cron` job `ct_tick` every 5 minutes → reminders, 11 AM digest (with catch-up), escalation resolution. Runs with every browser closed.
- **Data**: live only (demo and test data were removed on 18 Dec 2026, v2.0).
- **Master Sheet link (v2.0)**: the Google Sheet "Study Center Master" (tabs *Study Center Master* and *Stakeholder Directory*) is the source of truth.
  The sheet's Apps Script (`sheet/portal_link.gs`, appended to the sync script inside the sheet) sends a full snapshot to `ct_sheet_push` after every edit (installable onEdit trigger), every 5 minutes (`portalAuto`) and after each 10-minute source sync.
  Portal edits (Study Centers / People pages, editors listed in `app_settings.master_editors`) are queued in `sheet_changes`; the script pulls them (`ct_sheet_pull`), writes the cells and confirms (`ct_sheet_ack`) within 5 minutes.
  Rows are matched by the permanent **Portal Row ID** column (last column of the master), so repeated codes are safe. Removing a center in the portal sets Active = No; nothing is deleted.
  The script authenticates with a shared key kept in its Script Properties; only the SHA-256 is stored in `app_settings.sync_secret_sha`.

## SQL files (run in order on a fresh project)
`01_schema` tables + settings · `09_live_sync` master-sheet link, live data, edit functions · `02_sla` working-hour engine · `03_engine` identity, workflow, outbox · `04_api` browser RPCs · `05_escalation_scheduler` escalation, reminders, digest, tick · `06_admin_import` admin, sessions, import · `07_seed_grants` demo generator, grants, cron · `08_sender_claim` claim function for the sender · then `09`–`17` in order (`17_readiness`: Royalty, Kits and Set open in parallel after Program Creation; Order waits for both settlements; Website Push can be marked N/A).
After running, set `app_settings.sysadmin_emails` to the admin login emails.

## Messaging (not live yet)
`server/send-outbox/index.ts` is a Supabase Edge Function for Zoho Mail + WhatsApp Cloud API with retries, provider IDs and no-CC. It is **written but not deployed or tested** — it needs the organisation's Zoho OAuth details, a WhatsApp Business account with approved templates, and Ravindra's approval of any WhatsApp costs. After deploying, mark the channel `configured: true` in `app_settings.channels` only after a real test with approved recipients, then switch it live in Administration › Notifications.
Schedule it with pg_net: `select cron.schedule('ct_send','* * * * *', $$select net.http_post(url:='https://namzpdkocxmgoxkqjizf.supabase.co/functions/v1/send-outbox', headers:='{"Authorization":"Bearer <service key from Vault>"}'::jsonb)$$);`

## Verified SLA fixtures (no holiday)
Mon 12 PM → Mon 4 PM · Mon 3 PM → Tue 12 PM · Mon 5 PM → Tue 2 PM · Sat 5 PM → Mon 2 PM · Sun 12 PM → Mon 3 PM · Mon 6 PM → Tue 3 PM. 240 min = within SLA; 241 = Overdue; 300 = 5 Hours Pending; 420 = 1 Day Pending; 480 = 1 Day 1 Hour; 840 = 2 Days.


## Releasing an update
Bump the version in **three** places together: `js/config.js` (`version`), the `?v=` numbers in `index.html`, and `version.json`. Open pages check `version.json` every minute and show an orange "Reload now" strip when it differs.
