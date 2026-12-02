---
name: multi-tenant-saas
description: Plan and Fase 0 scaffolding to turn the kassa into a multi-tenant Postgres SaaS
metadata:
  type: project
---

The kassa is being evolved from single-tenant (one `kassa.db`, PIN from `.env`) into a
**multi-tenant SaaS**: accounts where each organisation configures its own POS. Hosted on
the owner's **own VPS**. Builds on [[generic-app-direction]].

**Locked decisions** (see `docs/MULTI_TENANT_DESIGN.md` for full rationale):
- DB: **PostgreSQL**, shared-schema, `account_id` on every tenant table (row-level scoping).
- Data layer: **Knex** + `db/index.js` `scoped(accountId)` — the only sanctioned way to touch
  tenant tables; `account_id` comes **only from the session**, never the client.
- Auth: email+password (`bcryptjs`), serverside sessions; cashier **PIN kept** as in-account
  operator switch. accounts + users + **memberships** (role owner/admin/cashier) from the start.
- Hosting: Docker Compose (Caddy auto-HTTPS → Node → Postgres) on the VPS.
- Email: provider later (Resend/Postmark); invites/reset stubbed for now.
- Tenant routing: from session now; subdomain-per-tenant later.

**Fase 0 done (scaffolding, additive — server.js still runs the SQLite app):**
`docs/MULTI_TENANT_DESIGN.md`, `knexfile.js`, `migrations/0001_init_multitenant.js`,
`db/index.js` (scoped layer), `scripts/import-sqlite.js` (kassa.db → Postgres account 1),
`Dockerfile`, `docker-compose.yml`, `Caddyfile`, `.dockerignore`, updated `.env.example` and
`package.json` (deps: knex, pg, bcryptjs; scripts: migrate*, import:sqlite). Migration NOT yet
run here (no running Postgres/daemon).

**Fase 0b done — server.js cut over to Postgres/Knex (async).** All endpoints go through
`scoped(req.accountId)`; `account_id` comes from an in-memory session (token → {accountId, role}).
Old SQLite server kept as `server.sqlite.js.bak`. Auth: `POST /api/auth/register` (email+password
+ org → account+owner+membership), `POST /api/auth/login` accepts `{email,password}` OR `{pin}`
(PIN resolves to the first account, falling back to env PIN — so the existing PIN LoginScreen still
works → account 1). `db/index.js` sets pg type parsers (numeric→float, bigint→int, timestamptz→ISO
string, date→string) so shapes match the old SQLite API. Verified end-to-end against the running
Postgres (register → products → "elke 5e gratis" promo → receipt totals → paid → stats; cascade
delete confirms isolation). Dev: `docker compose up -d db` (now bound to 127.0.0.1:5432) + `npm run
dev`; needs DATABASE_URL in .env matching POSTGRES_PASSWORD.

**Fase 1 done — accounts in the frontend + per-account display.**
- `LoginScreen.jsx` rewritten: "Account" tab (email+password login + register with org name) and
  "Kassa-PIN" tab (quick till login). api.js: `loginPassword`, `register`, `fetchDisplayToken`.
- Per-account customer display: server keeps `displayStates`/`sseClients` as Maps keyed by
  accountId. Public `/display-events` & `/display-data` take `?token=` (opaque display token stored
  in the account's `settings.data.displayToken`, created via `GET /api/display-token`).
  `App.jsx` builds the display URL with the token; `KlantenschermDisplay.jsx` reads it from the URL.
  Verified: two accounts get distinct tokens, one's push doesn't leak to the other, unknown token→404.
- Settings writes now store only the raw delta (`getRawSettings`), not the merged defaults.

**Fase 2 done — onboarding/setup wizard + settings secret-redaction.**
- `OnboardingWizard.jsx`: 4-step stepper (Welkom/naam → Categorieën → Producten → Afronden
  payment+PIN), reusing `CategoryEditor` and `Producten` directly. Shown once per account via
  `App.jsx` gate `needsOnboarding = token && role==='admin' && settingsLoaded && !dismissed &&
  settings.onboarded !== true`. Finish/Skip persists `{onboarded:true}` via `updateSettings`.
  Wizard sets cashier/admin PIN by sending `{cashierPin,adminPin}` through PUT /api/settings
  (admin-only) — no current-PIN dance needed for a fresh account.
- **Security fix:** `GET/PUT /api/settings` now run through `safeSettings()` which strips
  `adminPin`, `cashierPin`, `displayToken` from the response (previously any session could read the
  admin PIN). Verified: fresh account has no onboarded flag, secrets never appear in GET/PUT, flag
  persists.
- Account 1 and account 5 ("Codeio", user's own test account) are NOT onboarded → both show the
  wizard on next login (intended live demo). PIN login → account 1 → wizard; click "Overslaan" to
  skip.

**Fase 3 done — team invitations, accept flow, account switching.**
- Migration `0002_invitations.js`: `invitations` (account_id, email, role admin|cashier, token unique,
  invited_by nullable, accepted_at, expires_at; unique(account_id,email)). Applied (Batch 2).
- `src/mailer.js`: provider-agnostic, sends via Resend ONLY if `RESEND_API_KEY`+`MAIL_FROM` set,
  else logs the link; never throws. Invite endpoints always ALSO return the link so it works without
  a provider.
- Server: middleware now sets `req.userId`/`req.token`. Public: `GET /api/auth/invite/:token`,
  `POST /api/auth/accept` (existing user → verify password; new user → create). Authed:
  `GET /api/auth/accounts`, `POST /api/auth/switch` (deletes old session token, issues new one —
  verified a switch invalidates the prior token). Admin: `GET /api/team`,
  `POST /api/team/invite`, `PUT/DELETE /api/team/member/:userId`, `DELETE /api/team/invite/:id`.
  Guards verified: cashier blocked from /api/team (403); owner can't be removed/demoted (403);
  can't remove/demote yourself; reused invite token → 404.
- Frontend: `TeamManager.jsx` in Instellingen (admin) — members list with role dropdown + remove,
  pending invites with copy-link + revoke, invite form (email+role). Account switcher `<select>` in
  the header (App.jsx) when `fetchAccounts()` returns >1. Standalone `AcceptInvite.jsx` page at
  route `/invite?token=…` (main.jsx routes it like /display). api.js: fetchInvite, acceptInvite,
  fetchTeam, inviteMember, revokeInvite, removeMember, changeMemberRole, fetchAccounts, switchAccount.

**Fase 4 (hardening) done — persisted sessions, hashed PINs, rate limiting.**
- Migration `0003_session_hardening.js`: `sessions.user_id` now nullable (PIN sessions have no user).
  Applied (Batch 3).
- Sessions persisted to the `sessions` table (7-day TTL) with an in-memory cache; survive restarts
  (verified). `createSession`/`getSession`/`deleteSession` replaced the old Map; middleware is async.
- PINs stored hashed: `adminPinHash`/`cashierPinHash` (bcrypt). `verifyPin()` returns the unlocked
  role; `hasAdminPin()` gates change-pin. Env `PIN`/`CASHIER_PIN` are a plaintext bootstrap for the
  FIRST account only (`envPinApplies` = accountId === firstAccountId). Both `PUT /api/settings`
  (wizard path) and `change-pin` hash on write and drop plaintext; `safeSettings` strips the hashes.
  change-pin requires the current admin PIN unless none is set yet (first setup).
- `app.set('trust proxy', 1)`; in-memory `rateLimit()` → `authLimiter` (30 / 15min / IP, shared
  across register+login+accept). Verified: 30×401 then 429 under flood.

**Plans + settings/header cleanup done (no billing yet).**
- `src/plans.js`: PLANS (free/pro/business) with bilingual marketing copy + indicative prices;
  `PLAN_IDS`, `DEFAULT_PLAN`, `getPlan`. `accounts.plan` column already existed.
- Server: `GET /api/account` ({id,name,plan}), `PUT /api/account/plan` (requireAdmin, validates
  against PLAN_IDS; no payment — just records the choice). Verified: defaults to free, switch to
  pro persists, unknown plan → 400.
- Header: `AccountMenu.jsx` dropdown (account name + role & plan badges, account switcher if >1,
  "Abonnement beheren" → settings, logout) replaced the bare switcher `<select>` + logout button.
  App.jsx fetches `fetchAccount()` into `account` state and passes it down.
- Settings cleanup (`Instellingen.jsx`): removed the standalone "Rollen" card (role now in the
  header menu; its cashier-PIN hint folded into the PIN card). Added `Group` section headers:
  ACCOUNT (→ `PlanSelector.jsx` plan cards), BEHEER (Logo, PIN, Categorieën, Acties, Team, Backup,
  Betaalverzoek), WEERGAVE (taal + donker/tekstgrootte, moved to the bottom, visible to all roles).
  Verified live in-browser: header menu, plan cards, grouped settings all render correctly.

**Billing live — Mollie recurring subscriptions (decided: Mollie + auto-recurring).**
- `src/plans.js`: each plan has `billing` (`{amount:'12.00',interval:'1 month'}` for pro/business, `null`
  for free) + helper `planIsPaid`. `src/mollie.js`: fetch wrapper (createCustomer, createFirstPayment,
  getPayment, createSubscription, cancelSubscription; `mollieConfigured`).
- Migration `0005_billing.js`: adds to `accounts`: `mollie_customer_id`, `mollie_subscription_id`,
  `plan_pending`, `mollie_first_payment_id`, `billing_status` (none|pending|active|past_due|canceled|comp),
  `plan_renews_at`, `billing_failures` (int). NOT YET RUN here (no Postgres up) — run `npm run migrate` on
  an env with the DB. The /admin dashboard also depends on these columns.
- Flow: `POST /api/account/subscribe` (admin) creates/reuses a Mollie customer + a `sequenceType:first`
  payment → returns checkoutUrl; frontend redirects. On `paid` (via webhook OR return-sync) we create the
  recurring subscription and set plan active. `POST /webhooks/mollie` (public, urlencoded, acks 200 then
  `processMolliePayment`). `POST /api/account/billing/sync` re-checks the pending payment on return (so it
  works even when Mollie can't reach a localhost webhook). `PUT /api/account/plan` now only does free
  (which CANCELS the sub) + a no-Mollie-key dev fallback; paid plans while configured must use /subscribe.
- Paid↔paid plan switch (fixed): `/subscribe` tries an in-place switch on the existing mandate (create new
  sub → cancel old, no new checkout) and only falls back to a first-payment checkout if that fails;
  `processMolliePayment` uses `plan_pending` as the idempotency key and cancels the old sub before swapping,
  so no account is ever charged for two plans. A failed switch keeps the old sub active.
- Downgrade to free = keep-until-period-end (decided): `PUT /api/account/plan` to free cancels the Mollie
  sub (stops charges) but keeps `plan` + `plan_renews_at` with `billing_status='canceled'`; `resolveAccountBilling(acc)`
  lazily flips it to free once `plan_renews_at` passes (called in GET /api/account + accountHasCapability, so
  no scheduler). `downgradeToFree(accountId)` is the shared teardown (cancel sub, clear state, disable SumUp).
- past_due auto-downgrade (decided): migration 0005 adds `billing_failures` (int). A failed recurring charge
  increments it and sets `past_due`; at `BILLING_MAX_FAILURES` (3) it calls `downgradeToFree`. A paid charge
  resets the counter to 0. Frontend shows pending/past_due/canceled banners + "Loopt af op"/"Volgende incasso op".
- New-account starter categories: `STARTER_CATEGORIES` (eten/drinken/overig) seeded into the settings row at
  register, so fresh tenants don't inherit the legacy demo categories (account 1 still relies on SETTING_DEFAULTS).
- Graceful degrade: no `MOLLIE_API_KEY` → paid plans fall back to old "just record" behaviour, so dev/tests
  still pass (verified: vitest 7/7, vite build OK). Env: `MOLLIE_API_KEY` + `APP_URL` added to .env.example
  and docker-compose app env. Use a `test_` key in dev, `live_` in prod.
- Frontend: PlanSelector paid button → subscribe+redirect; shows pending/past_due banners, renews-at, and a
  "Betaling herstellen" retry. App.jsx handles `?billing=return` → syncBilling + opens plan settings. i18n
  keys updated (plan_subscribe/plan_renews/plan_fix_payment/plan_status_*/plan_billing_note).

**Platform admin dashboard (Tappy owner / super-admin).**
- Auth: env `SUPERADMIN_EMAILS` (comma-separated, lowercased) — a password user whose email is listed is a
  super-admin (PIN sessions never qualify). `isSuperadmin(userId)` + `requireSuperadmin` guard in server.js.
  No migration/role change; whitelist is the single source. Added to .env.example + docker-compose app env.
- Routes (all cross-account via raw `db`, NOT the scoped tenant layer): `GET /api/admin/whoami`
  (unguarded, returns {superadmin} so the UI can gate), `GET /api/admin/accounts` (list + grouped metrics:
  products/receipts/paidReceipts/members/donations/lastActivity), `GET /api/admin/accounts/:id` (detail:
  billing fields incl. Mollie ids, members, richer counts), `PUT /api/admin/accounts/:id/plan` (assign a
  plan WITHOUT charge → `billing_status='comp'` for paid, never expired/auto-downgraded; does NOT touch an
  existing Mollie sub — UI warns if one is running).
- Frontend: standalone page `src/components/AdminDashboard.jsx` at route `/admin` (added to main.jsx like
  /display, /invite). Dutch-only (internal tool, not in i18n). Summary tiles + searchable accounts table +
  right-hand detail drawer with plan-assign select, metrics, members. Gates: noauth→login link,
  denied→"alleen platformbeheerders". api.js: adminWhoami/adminAccounts/adminAccount/adminSetPlan.
- Suspend/delete accounts intentionally NOT built yet (needs login/middleware enforcement). Revenue sums
  skipped (needs the promotion logic); shows receipt counts instead. Possible next steps.

**Hardening pass (from a full-app review).**
- Timezone: `process.env.TZ` defaults to `Europe/Amsterdam` at server start (overridable; also set in
  docker-compose + .env.example). Fixes day/hour boundaries in `/api/stats` (and kas/dagrapport) that were
  computed in the container's UTC via `new Date().toDateString()/.getHours()`.
- Session revocation: `deleteSessionsForMembership(userId, accountId)` drops a user's sessions on an account;
  called from `PUT/DELETE /api/team/member/:userId` so a demoted/removed member loses access immediately
  (previously the 7-day session kept the old role). `switch` already handled its own case.
- Unknown `/api/*` routes now return JSON 404 (`app.use('/api', …)` before the SPA `*` fallback) instead of
  index.html/200. Receipt-item quantity is clamped to 1..999 (parseInt) on POST/PUT items.
- Donaties = Pro-only (decided): the App.jsx tab now carries `capability: 'donaties'` and all four
  `/api/donaties` routes use `requireCapability('donaties')`. Free accounts no longer see or can call it
  (existing donaties rows stay and still count in /api/stats, which is ungated — their own data).
- NOT done (larger, needs a running DB + frontend work): `/api/stats` and `/api/receipts` load full history
  into memory (push date filters/aggregation into SQL; paginate the receipts list). N+1 in /popular & /kas.
- Infra hardening: Caddyfile sets security headers (HSTS, nosniff, X-Frame-Options SAMEORIGIN,
  Referrer-Policy, Permissions-Policy, -Server); a CSP is written but commented out (must be tested against
  inline styles + Turnstile on /reserve before enabling). server.js has SIGTERM/SIGINT graceful shutdown
  (ends SSE, server.close, db.destroy, 10s force-exit). Dockerfile runs as `USER node`. package.json pins
  `engines.node >=20`. `scripts/backup-db.sh`: pg_dump of the compose db → gzip in BACKUP_DIR with
  RETENTION_DAYS pruning (for a VPS cron); restore via `psql`. Offline-at-the-till buffering NOT built
  (known product gap).

**Known gaps / next:**
- `.env` password mismatch: `DATABASE_URL=...kassa:kassa...` but `POSTGRES_PASSWORD=change_me`, so
  host `npm run migrate`/`npm run dev` need the URL fixed to `kassa:change_me@localhost:5432`.
  (Worked around with inline DATABASE_URL for the migration.)
- Capability gating is live (inkoop/sumup/reservations etc.); billing now charges for paid plans (above).
- New accounts are now seeded with neutral `STARTER_CATEGORIES` (eten/drinken/overig) in their settings
  row at register, so fresh tenants don't show demo categories. `SETTING_DEFAULTS` still holds the legacy
  pannenkoeken categories because account 1 relies on them (stored settings `{}`); to retire the legacy
  default, first write account 1's categories into its own settings row, else its products lose grouping.
- authLimiter budget is shared across register+login+accept per IP; split if a busy till hits it.
- Local Caddy only under the `prod` compose profile; locally the app is on 127.0.0.1:3001.
**Next — Fase 4 remainder:** tenant routing (subdomain-per-tenant w/ wildcard DNS+cert vs keep
session-based). Configure a real mail provider (RESEND_API_KEY + MAIL_FROM) on the VPS. For billing:
set MOLLIE_API_KEY + APP_URL on the VPS, run `npm run migrate`, and verify an end-to-end Mollie test
payment (test key) creates the subscription + webhook activation.
