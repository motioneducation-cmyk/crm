# Motion Universe — handover

Read this first if you are picking up Motion Universe (for example, in a new Claude chat).

- **Live site:** https://motioneducation-cmyk.github.io/crm/universe/
- **Code:** `universe/index.html` in this repo (`motioneducation-cmyk/crm`). The whole app is in that one file.
- **Status (22 Dec 2026):** live. Real email sign-in works through the Readiness Tower's Supabase project. Apps open from the page. Study centres and tasks in search are **live** from the Readiness Tower, limited to what the signed-in user may see. Ticket search is not connected yet.

## What it is

Motion Universe is the start page for Motion Education employees and study centre users. It is laid out like a Chrome new-tab page. Users sign in once with a work email, then find and open any Motion app, ticket, study centre or pasted link from one search box.

- **Brand:** Motion red logo, navy `#14254F`, royal `#213F7F`, orange `#E85B29`, surface `#F4F6FB`, Inter font.
- **Shortcuts:** Motion Ticketing 360°, Motion Readiness Tower, Motion Infra 360° (Motion BluePrint, catalogue id `intra`), Unidesk, Motion Education website and All Apps.
- **Live since 1 Jan 2027:** Motion Connect 360° (`connect/`).
- **Quarterly Audit:** the page `universe/audit/` is published but not linked; it goes live once `sql/audit.sql` is run and an admin has loaded the setup file.
- **Motion.Store (`store/index.html`), live since 2 Jan 2027, closed for orders until an admin opens it:** material ordering for study centres, laid out like a familiar shopping app. Eight login types: Study Centre, Finance, Accounts, Dispatch, Warehouse, Operations, Leadership, Admin (Super Admins are admins). Rules, money and tables: `sql/store.sql` (undo: `sql/store_rollback.sql`), same Supabase project as the Tower, only `ms_*` objects plus the buckets `ms-files` (private) and `ms-products` (public).
  - **Practice store: `store/?practice`.** It runs the same `sql/store.sql` inside the visitor's browser (PGlite) with `store/practice.sql` and `store/practice-data.sql`. It never touches the real database. Never run the two practice files on the real database.
  - **Order tracker (Team desk, every staff login):** where each open order is, who has it, how long it has waited (`ms_steps`, filled by a trigger) and follow-ups with replies and promised times (`ms_follows`). Dashboard bars open it filtered (`#/desk/track/Finance`, `/late`, `/toans`). Staff notes are never sent to a centre's login. WhatsApp and email only open a ready message; the app itself sends nothing outside.
  - **Look (v2, 2 Jan 2027):** Motion's slanted flag shape, one colour per class (`TONE`), Archivo for titles and prices, drawn products (`art()`). A real photo added to an item replaces its drawing everywhere. Keep the places of search, cart, filters and checkout: centres know them from Flipkart.
  - The store starts closed, with no prices, weights, courier rates or stock. An admin adds the real ones in Team desk › Set-up and rules, then opens it. Centre logins: Team desk › Logins › Bring centres from Connect 360 (reads `cc_centres.emails`, adds only). Never put prices, bank details or centre emails in this repo.
  - The wallet is a list of entries that are only added to. There is no payment gateway: centres send the UTR and Accounts credits it. No low-balance penalty is charged, because Finance has not confirmed the rule. The slip is not a tax invoice. The app sends no email or WhatsApp.
- **Branding Repository (`branding/index.html`, 3D in `branding/room3d.js`), live since 2 Jan 2027:** approved designs by place, in 3D rooms and lists, with PDF and CDR download; search in English, Hindi and Hinglish; requests for new designs. Rules and tables: `sql/branding.sql` (undo: `sql/branding_rollback.sql`), same Supabase project as the Tower, only `bl_*` objects plus the bucket `bl-refs`. First catalogue: `sql/branding_designs.sql`.
  - **Files stay in the branding Drive folder** ("Anyone with the link: Viewer"). Previews and downloads come straight from Drive. Never put Drive file ids in this public repo: they are only in the database.
  - **New designs:** put the preview, PDF and CDR (same file name) in the Drive folder. The Ticketing script lists the folder every hour; the files then show in Manage › New in the Drive folder, where the Branding team adds them with one form.
  - **Who sees what:** study centre (its email in Connect 360), Ops POC (named for a centre in Connect 360), management (can view all in the Tower), Branding team and extra admins (added in the app), any other Motion email, Super Admins. An admin can open the app as any of them: `?as=centre&who=…`, from Who sees what.
  - **Requests** go to the centre's Ops POC inside Ticketing 360 › Centre requests, who closes, asks, or sends to the Branding lead as a normal ticket. Its status comes back every 5 minutes. Code and keys: `branding/ticketing/README.md`.
  - **3D rooms** fill themselves: a design tagged to a place hangs in a free spot of its shape. `parts` in a design are the separate pictures on one sheet; `s` names a fixed spot.
  - Infra 360 has its own branding page with its own copy of the list (`BRANDLIB`).
- **NV Sir Helpdesk (`helpdesk/index.html` for staff, `helpdesk/ask/index.html` for students and parents):** Action Plan point 14. Rules and tables: `sql/helpdesk.sql` (undo: `sql/helpdesk_rollback.sql`), same Supabase project as the Tower, only `hd_*` objects. Uses `bl_ok` and `bl_centres` from `sql/branding.sql`.
  - **The student form needs no sign-in and starts closed.** While closed, only signed-in Motion people can send it. An admin opens it in Settings, after adding a helpdesk owner. Five functions are open to the public (`hd_form`, `hd_raise`, `hd_track`, `hd_reply`, `hd_rate`), with limits per phone and per network. A case opens only with its number and code.
  - **Flow:** every new case goes to the helpdesk team, who send it to Academics, Operations, Finance or the centre's Ops POC (from Connect 360). Departments do not see a case before that. Answered cases wait for the student to confirm, and close after 3 days without a reply.
  - **Privacy:** safety cases are seen only by the helpdesk, leadership and one named person. A student can ask that the centre is not told their name. Never put cases, names or numbers in this repo.
  - The app sends no WhatsApp, SMS or email. It only opens or copies a ready message. Time limits are proposed values, changed in Settings.
- **Pan India Camera Access (`cameras`), coming soon:** only a tile. The camera system is being built separately. When it has a page that needs sign-in, follow the note at its catalogue entry. Never put camera addresses, serial numbers, usernames or passwords in this repo.
- **Coming soon:** Training Module and Life at Motion Education. Each opens an "under development" note.
- **Projects (`projects/index.html`):** sheets, decks, documents, tasks and projects as entries, each with status, links, steps, notes, an automatic activity log and its own people (view or edit). Pins and order are per person. Rules and tables: `sql/projects.sql`, same Supabase project as the Tower. Only Super Admins can add entries. The entries live only in the database: never put them in this repo.
- **Motion Excellence (`excellence/index.html`), live since 1 Jan 2027:** Rewards & Recognition. Challenges, entries with photos, blind judging, winners, rewards and nominations. Rules and tables: `sql/excellence.sql` (undo: `sql/excellence_rollback.sql`), same Supabase project as the Tower, only `mx_*` objects plus the private bucket `mx-photos`. Super Admins are organisers; they add other organisers, judges and centre people inside the app. An organiser cannot be a judge. A challenge starts as a draft; prize amounts stay hidden until an organiser confirms them. Centre list: live from the Tower. The app sends no messages and no money. Student awards must not use test marks or ranks.
- **Top bar:** Zoho Mail, Life at Motion Education (Soon), the All Apps button and the user's avatar.
- **Footer:** Google Play and App Store links, and the Customize Universe button.

## How the file is organised

`universe/index.html` is built from separate source files. Inside it, in order:

1. The `<style>` block is the whole stylesheet (`css/universe.css`). Colour tokens are at the top.
2. A script with the sign-in settings (`window.MU_AUTH_CONFIG`). It sets `provider: 'supabase'`, the Tower's Supabase URL and **publishable** key, and `emailMode: 'code'`.
3. The Supabase JS library: `@supabase/supabase-js@2.45.4` from jsDelivr, the same version as the Tower.
4. `MU_CATALOGUE` is the **single app catalogue**. It drives the shortcuts, All Apps, search, link recognition and role checks, so **adding an app means adding one entry here.**
   - Logos are embedded here as `data:` PNGs.
   - `training` (Training Module) is `coming-soon` since 24 Dec 2026 and has no link yet. At launch: set its `url`, `match` and `availability: 'live'`, move its id from `upcomingShortcuts` to `defaultShortcuts`, set `place: 'core'`, and add it to `launcher.js`.
   - Each app has `availability`: `live`, `link-pending` or `coming-soon`.
5. `MU_SEARCH` is the search core, with no page code:
   - the domain check (`checkIdentity`);
   - app matching with aliases (it handles "360" with or without the ° sign);
   - link recognition (`classifyUrl`): exact host match, path matched on whole segments, longest path wins, lookalike and unsafe links blocked;
   - query parsing without AI ("my overdue tickets");
   - searching all sources in parallel, with timeouts.
6. `MU_DEMO` holds the **demo** connectors: sample users, centres, tickets and Tower tasks. Used only in demo mode. In live mode `MU_WORK` (after `MU_AUTH`) replaces them: it calls the Tower's `ct_me` and `ct_board` read-only with the user's own session, cached for 60 seconds.
7. `MU_AUTH` is sign-in. It has two modes: `live` (Supabase, same as the Tower: email + password, 6-digit code, reset by code, temporary password) and `demo` (the code is shown on screen; only used in the claude.ai preview).
8. `icon()` is a set of thin line icons.
9. The app itself:
   - sign-in screen;
   - home page;
   - search results (keyboard: Ctrl/Cmd+K, arrow keys, Enter, Esc);
   - All Apps, Customize (pin, hide, reorder, per user), account menu and sign-out;
   - Integration status table;

**Look (iOS style):** the `iOS look` CSS block holds the glass controls, app icons and apps panel. `TINT` sets each app's icon colours, `appIcon()` draws the icon, and `appsPanel()` is the Chrome-style apps menu. The home page is design B, chosen by Ravindra on 1 Jan 2027: a navy banner with the logo and search, and the apps in a white card below (CSS block `navy banner home`). The sign-in page is navy with a white card. Projects, Motion Excellence and the Live Work Board keep the light colours of the other Motion apps. App icons are one clean shape with the shadow below them: do not add gloss, inner rings or blur, because they soften the corners. He rejected a photo-like Earth background. `lockup()` draws the official logo (paths from `Motion_Logo.pdf`; tagline white on navy) with the word Universe on the same baseline. The opening animation is the `opening motion` CSS block; it plays when the page opens and is off for people who choose reduced motion. `earth.webp` and `earth-s.webp` belong to the earlier dark space theme (last in commit 81d7b54) and are not used now.

**Nine-dots button in every app:** `universe/launcher.js` puts a Motion apps button in the header of the Readiness Tower, Motion Infra 360° and the Motion Ticketing page. Its `APPS` list is separate from the Universe catalogue in `index.html`: change both when an app is added. Connect 360 and Quarterly Audit use the same file (only their older Claude pages hold copies). The Ticketing page shows it in a 44px bar above the Apps Script frame; the Apps Script app itself is unchanged.

**Motion Quarterly Audit:** page `universe/audit/index.html`, database `universe/sql/audit.sql` (undo: `audit_rollback.sql`), photos in the private bucket `qa-photos`. Records are JSON documents in `qa_docs`, changed only through `qa_write`; every change is in `qa_log`, and a deleted audit keeps its row (`gone`). Access: Tower Super Admins are admins; Operations people in the Stakeholder Directory can audit and management can view; anyone else is added in the app under People. Centre contacts and scores are only in the database: never put them in this public repo. The older Claude page of this app is not connected to it.

**Orange "new version" strip:** `universe/update.js` shows it in Universe, Projects, Motion Excellence, the Live Work Board, Connect 360 (`connect/`), Quarterly Audit and the Ticketing outer page. It notices any change to that page by itself, so there is no version number to bump. Every new app page must carry its script tag (see the top of the file). The Readiness Tower and Infra 360 have their own strip and still need their `version.json` bumped with every release; the Ticketing app inside the frame has its own too.

**Editing:** change `universe/index.html` directly and commit to `main`. GitHub Pages republishes in about a minute. Upload only inside `universe/`, because the CRM's own `index.html` is at the repo root.

The original multi-file source, with tests (43 search checks, 60 browser checks and 14 live-sign-in checks run against a stand-in Supabase), `CONFIGURATION.md`, `GO-LIVE.md` and `TEST-REPORT.md`, is in `Motion-Universe-source.zip`. Ask for it from whoever handed this over.

## Sign-in setup (done)

Universe uses the **Readiness Tower's Supabase project** (`motion-control-tower`, ref `namzpdkocxmgoxkqjizf`). Universe and the Tower are on the same site, so they share one browser session: signing in to one also signs you in to the other.

These settings have already been changed in that project:

- **SQL function `public.mu_before_user_created`:** new accounts are allowed only for exact `@motion.ac.in` / `@motioniitjee.com` addresses, or for people the Tower already allows (`ct_team_email()`: an active Stakeholder Directory person or a system admin). Existing accounts are untouched.
- **Authentication → Hooks:** "Before User Created" calls that function and is **enabled**.
- **Authentication → URL Configuration:** the redirect URL `https://motioneducation-cmyk.github.io/crm/universe/**` was added.

**Who gets in (since 25 Dec 2026):** any `@motion.ac.in` / `@motioniitjee.com` address, plus any address the Tower allows (`ct_login_check`: an active person in the Stakeholder Directory). First visit: 6-digit code by email, then set a password. After that: email + password. The account and password are shared with the Tower, and a temporary password set in the Tower (People > person > Set temporary password) works here; the person must then choose their own. Someone in the Directory is registered with `ct_register` on their first search, as the Tower does. The emails carry only a code, and their button opens the Tower.

The page checks this in the browser before sending any email, and refuses entry to any other session. It does not end that session, because the Tower shares it. Signing out of Universe also signs the user out of the Tower in that browser.

## Still to do

1. **Email sender: done.** Sign-in emails have gone through a Zoho mailbox since 23 Dec 2026, up to 100 per hour for Universe and the Tower together.
2. **Real search data.**
   - Ticketing: a read-only, role-checked search in its Apps Script.
   - Tower: done (see `MU_WORK`). A smaller `ct_search` RPC would be lighter than loading the full board; optional.
   - Website: read the sitemap.
   - Demo mode still needs `MU_DEMO`; live mode uses only its website connector.
3. **Record links.**
   - Ticketing has no `?ticket=` or filter route yet.
   - The Tower supports `#cs=<centre>`, but has no step anchor.
   - Both are changes to live apps, so get approval first.
4. **Links:** Infra 360° and Unidesk links were added on 23 Dec 2026. Both keep their own sign-in.
5. **To confirm:**
   - the Zoho Mail data centre (`mail.zoho.in` is assumed);
   - whether the store listings (Motion Learning App) are the app meant for staff;
   - content for Life at Motion Education.
6. **Roles:** every verified Motion address currently gets the "employee" role with all centres. Connect a staff directory for real roles and centre scope.
7. **Other apps:** Zoho Mail, Infra 360° and Unidesk still have their own sign-ins. Connecting them to one corporate login (OIDC/SAML) is a later step.

## Rules this project follows

- Don't modify the existing live apps (CRM, Readiness Tower, Infra 360 / blueprint) without approval. Universe lives only in `universe/`.
- Never put passwords, the service-role key or other secrets in this public repo. The Supabase publishable key is public by design.
- Label sample data as sample. Don't call an integration live until it has been tested against the real system.
- No paid APIs or third-party automation services. Reuse the existing infrastructure (GitHub Pages and Supabase).
