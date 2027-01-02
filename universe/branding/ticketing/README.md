# Centre requests inside Ticketing 360

Ticketing 360 is a Google Apps Script project ("Motion Branding CRM"), so its code is not served from this repo. These two files are the copy of what was added to it on 2 Jan 2027 (version 43):

- `bridge.gs` is at the end of the script file. `syncTracker` calls `brSync` at its end.
- `client.js` is in `Index`, just before `const SEG =`. `navItems`, `render` and `load` each have one added line.

**Keys.** `BR_KEY` (the bridge key) and `BR_FOLDER` (the branding Drive folder) are Script Properties. The database keeps only the key's SHA-256, in `bl_settings`, row `bridge`. To change the key: delete `BR_KEY`, run `brSetup`, and put the new fingerprint in that row.

**To go back:** Deploy › Manage deployments, and choose the version before 43. The older version simply does not show Centre requests; they keep waiting in the repository.
