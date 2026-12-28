# Live Work Board

Shows one person's work in plain words, with the technical record and proof beside it. Shared by email, view only.

| Part | File |
|---|---|
| Page | `index.html` |
| Tables, access rules, hash chain | `../sql/work.sql` (same Supabase project as the Readiness Tower, only `mw_*` objects) |
| Laptop recorder (Windows PowerShell 5.1, no admin rights) | `recorder/WorkRecorder.ps1`, rules in `recorder/rules.json` |
| AI work log link (Apps Script in the Master Project Tracker) | `recorder/ai-work-log.gs` |

**Going live, in this order:** run `work.sql`; publish the page; create the board; run `1 Install.cmd` on the laptop and press Connect; run `startWorkBoard` in the tracker's Apps Script and press Connect. Each source makes its own key; the board receives only its SHA-256.

**Rules**
- Never put entries, keys or pictures in this public repo.
- A change to `WorkRecorder.ps1` or `rules.json` must be copied to the laptop too, or the Proof check says they differ.
- The recorder never measures hours, idle time or time spent. Do not describe the board as an attendance record.
- Live is shown only while the laptop recorder is in contact. Never show work as going on while the laptop is off.
- Limits a reviewer should know are listed on the page under Proof check > What this cannot prove.

**Tested (26 Dec 2026):** database rules, recording rules, and the page end to end against a local copy. Live since 26 Dec 2026 (database and page). Recorder 1.3 passed its self-test on Windows, pictures included. `WorkRecorder.ps1 -SelfTest` checks the Windows parts and sends nothing.
