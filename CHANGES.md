# CHANGES — Hospital app → Women Affairs Management System

Source of truth: the "Women Affairs App – Conversion Plan" spreadsheet (Roles, Records, Mapping, Phases). Where the prompt and the sheet differ, the sheet was followed.

## READ FIRST — what was and was not tested
* The build sandbox has **no network**, so `npm install` could not run and the app could not be started with the real packages.
* Instead every section file was loaded under Node 22 with throw-away stand-ins for express / express-session / better-sqlite3 (backed by Node's built-in `node:sqlite`) / bcryptjs / multer / qrcode, and the **real route handlers** were called with fake requests. Result: all 36 section files log "Loaded"; **184 scenario checks passed, 0 failed** (health, login page, top-admin login + forced password change, staff of every role created with a blank phone, duplicate phone → friendly 400, every role's dashboard, centre creation, beneficiary registration with no phone/email (twice), photo field, optional beneficiary login, QR tag, reports, the full grant workflow, and **403 on Case Management and Referrals for every role that is not allowed, including the Director**).
* **NOT verified here — please check after the first deploy:** a real `npm install` on Node 22 (better-sqlite3 ^11.10 has prebuilt binaries; multer 2.x), real HTTP/cookie/session behaviour, a multipart photo upload through real multer, and the Render + Whogohost steps. `/health` and the first login are the smoke test.
* `package-lock.json` could not be generated offline. Run `npm install` once and commit the single `package-lock.json` (npm only).

## Phases (as in the Phases sheet)
1. Foundation: core, roles, numbering, auth, branding, sessions, uploads, health, deployment files.
2. Modules: centres, beneficiaries, staff, documents, grants, follow-ups/inspections, assets, next of kin & guarantors, dashboards, QR, notifications, reports, API.
3. New modules + clean-up: Case Management, Programmes & Enrolment, Cooperatives, Referrals, Outreach & Training; text, Hausa, docs, frontend.

## Files
**Rewritten:** 01 core, 04 top dashboard stats, 06 dashboards, 08 centres-shelters (was ward structure), 10 beneficiary-management, 12 documents, 13 grants-disbursements (was billing), 14 followups-inspections (was ward rounds), 15 assets-equipment (was medical equipment), 17 reports, 23 API, 30 next-of-kin-guarantors.
**Edited:** 02, 03, 05, 07, 09, 11, 16, 20, 21, 26, 28, 29 (roles/routes/text), package.json, render.yaml, public/manifest.json, sw.js, offline.html, icons and logo (regenerated), `.env.example`, `.gitignore`, DEPLOY-RENDER.md. Files 18, 19, 22, 24, 25, 31, 32, 33 changed only in role keys/text.
**Added:** 34-case-management, 35-programmes (programmes + enrolments), 36-cooperatives, 37-referrals, 38-outreach-training. (27 does not exist, as in the original.)
**Frontend:** index.html, config.js (`window.WOMEN_AFFAIRS_CONFIG.BACKEND_URL` placeholder), README.txt (Hausa), icons; `.htaccess` and the "backend online" indicator kept.
Routes renamed per the Mapping sheet: /patients→/beneficiaries, /wards→/centres, /payments→/grants, /rounds→/inspections, /equipment→/assets, /gm/…→/psc/….

## Decisions and assumptions
1. **Ministry name/state and ORG_CODE were blank.** ORG_CODE comes from the environment (default `MWA`) and is editable in Settings (new numbers only); the ministry name is editable in Settings → Branding. Format = the sheet's `{ORG_CODE}/{PREFIX}/{YEAR}/{6-digit}` (e.g. `MWA/BEN/2026/000001`), one atomic counter per prefix and year.
2. **Role keys** are the lowercase prefixes: psc, dir, ict, reg, spo, wdo, swk, rec, out, lgd, fin, stf, ben. Module access follows the Roles sheet; "groups" is allowed wherever "chat" is.
3. **Director vs confidential cases:** the Roles sheet says the Director gets "everything except EDC", but the Records/Phases sheets and your prompt restrict Case Management to LGD, Social Workers (own cases) and the Permanent Secretary. The explicit restriction wins: **the Director cannot open Cases or Referrals** (nor case-type documents). If you want the Director included, add `'dir'` to `CONFIDENTIAL_MODULES` in 01.
4. **Social Workers see own cases only:** cases assigned to them or opened by them. Referrals: ones they made or that belong to their cases. Legal Desk and Permanent Secretary see all. Other workers' cases return 403 and the attempt is audited.
5. **Names hidden:** case and referral lists show number, type, status and date only. Opening a case/referral reveals the name and writes a separate audit row ("Case viewed (name revealed)") with the case number, on top of the gate's audit of every request to /cases and /referrals.
6. **Survivor category:** the vulnerability category "GBV Survivor" can be seen, set or filtered only by psc, lgd, swk. Everyone else sees "—"; the Registry, Outreach etc. cannot choose it; editing a record never wipes it; reports merge it into "Other"; quick view and the beneficiary ID card never show category; the API omits those beneficiaries entirely. Opening a GBV-type case sets the category automatically when it was empty. Single category per beneficiary (the sheet lists one field).
7. **Documents:** categories Registration Form, Certificate, Court Order, Referral Letter, Report, Other. **Court Order and Referral Letter are confidential** (psc, lgd, swk only), in lists, pages and file downloads.
8. **Grants workflow:** SPO (or PSC/DIR) requests; SPO/PSC/DIR approve or reject (reason required); Finance & Grants Officer (or PSC/DIR) disburses and the receipt is issued; the officer who approved cannot disburse the same grant. Loans need a guarantor (a next-of-kin flagged as guarantor belonging to the same beneficiary). Receipt number = grant number (GRN). "Staff with granted features" can never get Grants, Cases or Referrals.
9. **Roles the sheet leaves unspecified:** Cooperatives & Groups → SPO and WDO (plus PSC/DIR); Outreach & Training → OUT only (plus PSC/DIR), as the sheet lists it only for OUT; Enrolments is its own module so Records Officers can enrol/update without creating programmes; Referrals follow Case Management; Finance sees beneficiaries read-only; Legal Desk sees beneficiaries read-only and cannot register them.
10. **Beneficiary login is optional:** a tick-box at registration (needs email or phone; the registration number also works as login). A temporary password is shown once and a change is forced. A beneficiary sees only notifications, chat and her own programme status. Without the tick-box there is no password and no login.
11. **Phone and email** are optional everywhere and stored as NULL when blank; duplicates give a plain 400 page; a last-resort handler replaces any bare "Server Error".
12. **Top admin** (Permanent Secretary) comes from `GM_EMAIL` / `GM_PASSWORD` (names kept as you specified). A random password is printed once in the log if missing; forced password change, profile completion and the EDC password/recovery key are unchanged. Delete GM_PASSWORD from Render after the first login.
13. **Uploads:** no public folder; `/uploads/<file>` needs a login and the right role (staff photos: any user; beneficiary photos: beneficiary access; documents: documents access + category rule). The service worker never caches pages or uploads.
14. **Sessions:** a small SQLite session store in 01 (no extra dependency). Without SESSION_SECRET a temporary random one is used with a warning.
15. **Centres:** types Women Development Centre, Skills Centre, Shelter, Day Care, Resource Centre; occupancy counts beneficiaries placed there; full or non-active centres refuse placements.
16. **Theme:** "Deep Purple & Teal" is the default in the existing Appearance manager; a dark theme is also seeded. The sheet marked the palette "to confirm" — the colours are `#3E1F63` and `#0F8B8D`.
17. Known pre-existing behaviour left as is: the language choice is held in a module variable per request (not concurrency-clean).
18. The case type "Custody" (child custody) and the word "disbursed" are legal/finance terms, not the removed custodial-centre or hospital vocabulary. The referral destination "Hospital" was renamed "Health Facility" to satisfy the no-hospital-words rule.

## Grep sweep (backend, frontend, docs, comments, manifest)
Case-insensitive, whole words: hospital, asibiti, "marasa lafiya", patient(s), ward(s), doctor(s), nurse(s), consultant(s), MDCN, NMCN, blood group, genotype, umazunn, umz, billing → **0 matches**. Previous-project words (inmate, custodial, warder, cell block, surety, prison, correctional) → 0 matches; the only hits for "custody" are the legitimate case type above.
