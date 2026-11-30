# Tappy POS — Scouting Kassa

Een lichtgewicht, meertalige **point-of-sale / kassasysteem** voor verenigingen,
scoutinggroepen en kleine evenementen. Neem bestellingen op, toon een
QR-betaalverzoek op een los klantenscherm, houd inkoop, donaties en kas bij, en
bekijk omzet- en winststatistieken — alles vanuit de browser, op telefoon,
tablet of laptop.

De applicatie is opgezet als **multi-tenant SaaS**: meerdere organisaties draaien
elk hun eigen kassa achter een eigen account, op dezelfde installatie.

> **Repo:** `scouting-kassa` · **Product:** Tappy POS

---

## Inhoud

- [Functionaliteit](#functionaliteit)
- [Techstack](#techstack)
- [Architectuur](#architectuur)
- [Projectstructuur](#projectstructuur)
- [Aan de slag](#aan-de-slag)
  - [Vereisten](#vereisten)
  - [Lokaal ontwikkelen](#lokaal-ontwikkelen)
  - [Draaien met Docker](#draaien-met-docker)
- [Omgevingsvariabelen](#omgevingsvariabelen)
- [Routes & URL-structuur](#routes--url-structuur)
- [API-overzicht](#api-overzicht)
- [Multi-tenancy & datamodel](#multi-tenancy--datamodel)
- [Abonnementen & capabilities](#abonnementen--capabilities)
- [Integraties](#integraties)
- [Database & migraties](#database--migraties)
- [Testing](#testing)
- [CI/CD (GitHub Actions)](#cicd-github-actions)
- [Roadmap](#roadmap)

---

## Functionaliteit

- **Kassa / bonnen** — bestellingen opnemen, producten per categorie, kortingen,
  acties/promoties, fooi/donatie op een bon, en meerdere betaalmethoden per bon.
- **Klantenscherm** — een los scherm (`/display`) dat live meekijkt via SSE en een
  QR-betaalverzoek toont; expliciet te openen op POS of klantenscherm.
- **Kiosk-/selfservicemodus** — aanzet voor zelf bestellen door de klant.
- **Producten & categorieën** — beheer met sorteervolgorde, beschikbaarheid,
  verkoopprijs én inkoopprijs (voor winstberekening).
- **Acties / promoties** — configureerbare kortingsregels die automatisch op een
  bon worden toegepast.
- **Inkoop** — inkoopbonnen registreren (met wie de bon indiende) als kostenpost.
- **Donaties** — losse donaties bijhouden.
- **Kas & correcties** — kasopening/-afsluiting per dag, met handmatige correcties
  voor zowel contant als QR-betalingen.
- **Statistieken & dagrapport** — omzet, huidige winst en *verwachte* winst (incl.
  openstaande bonnen), best verkochte producten, filters (vandaag/gisteren/alles).
- **Teams & rollen** — gebruikers per account met rollen (`owner` / `admin` /
  `cashier`), uitnodigingen via e-mail of gedeelde kassa-PIN.
- **Onboarding-wizard** — nieuwe organisaties richten POS-naam, categorieën,
  producten, betaalverzoek en PIN(s) stapsgewijs in.
- **Backup & restore** — exporteer en importeer de accountdata.
- **Meertalig** — Nederlands en Engels (eigen i18n-woordenboek in `src/i18n.js`).
- **Publieke landingspagina** — marketing-/welkomstpagina op de root-URL.

---

## Techstack

| Laag | Technologie |
|---|---|
| **Frontend** | [React 18](https://react.dev/), [Vite 5](https://vitejs.dev/) (build & dev-server) |
| **UI** | Eigen CSS (`src/styles.css`, `src/landing.css`), [Lucide](https://lucide.dev/) iconen, [Recharts](https://recharts.org/) grafieken, Fontsource fonts (Inter, Bricolage Grotesque) |
| **Backend** | [Node.js](https://nodejs.org/) 20+, [Express 4](https://expressjs.com/) (ESM) |
| **Database** | [PostgreSQL 16](https://www.postgresql.org/) via [Knex](https://knexjs.org/) + `pg` |
| **Auth** | E-mail + wachtwoord (`bcryptjs`), serverside sessies (token), kassa-PIN voor snelle operatorwissel |
| **Realtime** | Server-Sent Events (SSE) voor het klantenscherm, per account |
| **i18n** | Eigen lichtgewicht woordenboek (NL/EN), geen externe library |
| **Betaling** | QR-betaalverzoek (banklink) + optionele [SumUp](https://sumup.com/) pin-integratie |
| **E-mail** | Providerstub (`src/mailer.js`) — uitnodigingstokens worden gelogd tot een provider is gekoppeld |
| **Hosting** | Docker Compose: [Caddy](https://caddyserver.com/) (auto-HTTPS) → Node → Postgres |

---

## Architectuur

```
Internet ──HTTPS──> Caddy (auto Let's Encrypt, reverse proxy)
                      └─> Node/Express (server.js)  :3001
                            ├─ serveert de gebouwde frontend uit dist/
                            ├─ /api/*  REST-API (tenant-scoped)
                            ├─ /display-events  SSE klantenscherm (per account)
                            └─> PostgreSQL (Knex + scoped datalaag)
```

- **Eén server, twee rollen.** `server.js` serveert zowel de statische frontend
  (`dist/`) als de JSON-API onder `/api`. Niet-API-routes vallen terug op
  `dist/index.html` (SPA-fallback), waarna de client op basis van het pad de
  juiste component rendert (zie [Routes](#routes--url-structuur)).
- **Tenant-scoping als #1 regel.** Alle toegang tot tenant-data loopt verplicht
  via `scoped(accountId)` in `db/index.js`, dat elke read op `account_id` filtert
  en elke insert ermee stempelt. Het `account_id` komt **uitsluitend uit de
  sessie**, nooit uit de request. Zie `docs/MULTI_TENANT_DESIGN.md`.
- **Rate limiting.** Een in-memory limiter beschermt auth-endpoints tegen
  brute-force (30 pogingen / 15 min per IP).

---

## Projectstructuur

```
scouting-kassa/
├─ server.js                # Express-server: API, SSE, SPA-fallback, auth, rate limit
├─ db/
│  └─ index.js              # Knex/pg pool + scoped() tenant-datalaag
├─ knexfile.js              # Knex-config (development / production)
├─ migrations/              # Knex-migraties (schema)
│  ├─ 0001_init_multitenant.js
│  ├─ 0002_invitations.js
│  └─ 0003_session_hardening.js
├─ src/                     # React-frontend
│  ├─ main.jsx              # Entrypoint + client-side routing op pathname
│  ├─ App.jsx               # Hoofd-app (de kassa)
│  ├─ api.js                # Fetch-wrapper richting /api
│  ├─ i18n.js               # NL/EN woordenboek
│  ├─ plans.js              # Abonnementen & capabilities
│  ├─ promotions.js         # Promotie-/kortingsberekening (gedeeld met server)
│  ├─ sumup.js, mailer.js   # Integraties (server-side helpers)
│  ├─ styles.css, landing.css
│  └─ components/           # BonDetail, NieuweBon, Producten, Overzicht,
│                           #   KlantenschermDisplay, LandingPage, TeamManager, …
├─ public/                  # Statische assets (logo/favicon)
├─ dist/                    # Vite-buildoutput (gegenereerd)
├─ scripts/                 # SumUp-hulpscripts (reader pairen/lijsten)
├─ docs/MULTI_TENANT_DESIGN.md
├─ docker-compose.yml       # db + app + caddy
├─ Dockerfile               # bouwt de frontend en draait de server
├─ docker-entrypoint.sh     # migraties draaien, dan server starten
├─ Caddyfile                # reverse proxy + auto-HTTPS
└─ TODO.md                  # openstaande verbeteringen
```

---

## Aan de slag

### Vereisten

- **Node.js 20+** en npm
- **PostgreSQL 16** (lokaal, of via de meegeleverde Docker-stack)
- Optioneel: **Docker** + Docker Compose voor de volledige stack

### Lokaal ontwikkelen

1. **Dependencies installeren**
   ```bash
   npm ci
   ```
2. **Omgeving instellen** — kopieer het voorbeeld en vul het in:
   ```bash
   cp .env.example .env
   ```
   Zorg dat `DATABASE_URL` naar een draaiende Postgres wijst. Snel een database
   opstarten met alleen de db-container:
   ```bash
   docker compose up -d db
   ```
3. **Migraties draaien**
   ```bash
   npm run migrate
   ```
4. **Dev-servers starten**
   ```bash
   npm run dev
   ```
   Dit start de API (`server.js`) op **:3001** én de Vite-dev-server met
   hot-reload. Open tijdens het ontwikkelen de **Vite-URL** (standaard
   `http://localhost:5173`) voor live herladen; Vite proxyt `/api` en de
   display-endpoints door naar :3001.

> **Let op:** `http://localhost:3001` serveert de *gebouwde* frontend uit `dist/`,
> niet je live wijzigingen. Draai `npm run build` (of gebruik de Vite-URL) om de
> laatste frontend op :3001 te zien.

### Draaien met Docker

De volledige productie-achtige stack (Postgres + app + Caddy):

```bash
cp .env.example .env        # vul waarden in (o.a. POSTGRES_PASSWORD, DOMAIN)
docker compose --profile prod up -d --build
```

- De app is bereikbaar via Caddy op `DOMAIN` (bij `DOMAIN=localhost` op plain
  HTTP :80; bij een echt domein haalt Caddy automatisch een Let's Encrypt-cert).
- De container draait bij elke boot eerst de migraties en start daarna de server.

**Frontend-wijziging zichtbaar maken in de container** — de frontend wordt in de
image *gebouwd*, dus na een codewijziging opnieuw bouwen:
```bash
docker compose up -d --build app
```

---

## Omgevingsvariabelen

Zie `.env.example`. De belangrijkste:

| Variabele | Omschrijving |
|---|---|
| `DATABASE_URL` | Postgres-connectiestring voor app en Knex (host-side / dev / migrate). |
| `POSTGRES_PASSWORD` | Wachtwoord voor de Postgres-container in docker-compose. |
| `PIN` | Admin-kassa-PIN voor de snelle till-login (eerste account). |
| `CASHIER_PIN` | *(optioneel)* Cashier-PIN met beperkte toegang. |
| `DOMAIN` | Domein dat Caddy serveert en waarvoor het een TLS-cert haalt (`localhost` lokaal). |

> Secrets horen **niet** in git — houd `.env` lokaal.

---

## Routes & URL-structuur

De frontend bepaalt op basis van `window.location.pathname` welke weergave
laadt (`src/main.jsx`):

| Pad | Weergave |
|---|---|
| `/` (en alles anders) | Publieke **landingspagina** |
| `/app` | De **kassa-app** (login → POS) |
| `/display` | **Klantenscherm** (SSE, `?token=` identificeert het account) |
| `/invite` | **Uitnodiging accepteren** (`?token=`) |

Query-parameters `?login=1` en `?register=1` op `/app` openen direct het inlog-
resp. registratiescherm.

---

## API-overzicht

Alle endpoints onder `/api` zijn tenant-scoped op de ingelogde sessie. Een
greep uit de routes (zie `server.js` voor de volledige lijst):

- **Auth** — `POST /api/auth/register`, `/login`, `/logout`, `/accept`,
  `/change-pin`, `/switch`; `GET /api/auth/accounts`, `/auth/invite/:token`
- **Account & team** — `GET/PUT /api/account`, `/account/plan`, `GET /api/team`,
  `POST /api/team/invite`, `PUT/DELETE /api/team/member/:userId`
- **Producten** — `GET/POST /api/products`, `PUT /api/products/reorder`,
  `PUT/DELETE /api/products/:id`, `GET /api/products/popular`
- **Bonnen** — `GET/POST /api/receipts`, `GET/PUT/DELETE /api/receipts/:id`,
  `POST /api/receipts/bulk`, item-endpoints onder `/receipts/:id/items`
- **Inkoop / donaties / kas** — CRUD onder `/api/inkoop`, `/api/donaties`,
  `/api/kas` (incl. `/kas/:id/correcties`)
- **Instellingen & stats** — `GET/PUT /api/settings`, `GET /api/stats`
- **SumUp** — `POST /api/sumup/checkout`, `GET /api/sumup/checkout/:id/status`
- **Backup** — `GET /api/backup`, `POST /api/restore`
- **Overig** — `GET /healthz` (healthcheck), `GET /display-events` (SSE),
  `GET /display-data`

Admin-only routes zijn beschermd met `requireAdmin`; plan-afhankelijke functies
(`inkoop`, `sumup`) met `requireCapability(...)`.

---

## Multi-tenancy & datamodel

Het schema is shared-schema met `account_id` op elke tenant-tabel. Centrale
auth-tabellen (`accounts`, `users`, `memberships`, `sessions`) zijn niet
tenant-scoped. Tenant-tabellen: `products`, `receipts`, `receipt_items`,
`inkoop`, `donaties`, `kas`, `kas_correcties`, `settings`.

De gouden regel: **alle** tenant-toegang loopt via `scoped(accountId)` uit
`db/index.js`; directe `db('products')…`-calls zonder scoping zijn in
applicatiecode verboden. Zie **`docs/MULTI_TENANT_DESIGN.md`** voor het volledige
ontwerp, de fasering en de open punten.

---

## Abonnementen & capabilities

Drie plannen (`src/plans.js`), nu selecteerbaar maar nog **niet gefactureerd**:

| Plan | Prijs | Ontgrendelt o.a. |
|---|---|---|
| **Gratis** | €0 | 1 kassa, onbeperkt bonnen, klantenscherm, categorieën & acties |
| **Pro** | €12/mnd | Inkoop & donaties, tot 10 teamleden, statistieken & export, e-mailuitnodigingen |
| **Business** | €29/mnd | SumUp-pinbetalingen, onbeperkt teamleden, meerdere kassa's |

`capabilities` is cumulatief; features worden in de code afgedwongen met
`planHasCapability(...)` / `requireCapability(...)`. Vandaag afgedwongen:
`inkoop` (Pro+) en `sumup` (Business).

---

## Integraties

- **QR-betaalverzoek** — een bankbetaallink (bijv. ING) wordt per account
  ingesteld en als QR op het klantenscherm getoond.
- **SumUp** — optionele pinbetaling via een SumUp-reader (Business-plan).
  Hulpscripts: `scripts/pair-sumup-reader.mjs` en `scripts/list-sumup-readers.mjs`.
- **E-mail** — `src/mailer.js` is een stub tot een provider (Resend/Postmark/SES)
  wordt gekoppeld; zolang die ontbreekt worden uitnodigingstokens gelogd.

---

## Database & migraties

Beheerd met Knex (`knexfile.js`, map `migrations/`):

```bash
npm run migrate            # pas openstaande migraties toe (knex migrate:latest)
npm run migrate:rollback   # rol de laatste batch terug
npm run migrate:make <naam># maak een nieuwe migratie
```

In Docker draaien de migraties automatisch bij elke start van de app-container
(`docker-entrypoint.sh`).

---

## Testing

De standaard testopzet draait op **Vitest**, met **React Testing Library** voor
componenten en **Supertest** voor de Express-API.

```bash
npm test          # watch-modus (lokaal ontwikkelen)
npm run test:run  # eenmalig draaien (CI)
```

- **Config** — `vite.config.js` (`test`-blok): jsdom als standaardomgeving,
  `globals: true`, en `src/test/setup.js` laadt de jest-dom-matchers.
- **Frontend-tests** draaien in jsdom. API-tests kiezen Node via een
  `// @vitest-environment node`-comment boven het bestand.
- **Testbestanden liggen naast de code** (`*.test.js` / `*.test.jsx`):
  - `src/promotions.test.js` — unit-tests van de promotie-engine (pure functie).
  - `src/components/Toast.test.jsx` — component-test met React Testing Library.
  - `server.test.js` — API-test met Supertest (importeert de Express-`app`).

> `server.js` start alleen een listener als het direct wordt uitgevoerd
> (`node server.js`); bij import door Supertest niet. De voorbeeld-API-test raakt
> de database niet. Voor volledige `/api`-tests laat je `DATABASE_URL` naar een
> wegwerp-testdatabase wijzen, draai je de migraties en seed je een account.

---

## CI/CD (GitHub Actions)

Twee workflows in `.github/workflows/`:

- **`ci.yml`** — draait de testsuite bij elke push naar `main` en op pull
  requests richting `main` (met een Postgres-service zodat de datalaag kan
  verbinden).
- **`deploy.yml`** — rolt een release uit naar de VPS wanneer je een
  **versie-tag** (`v*`) pusht. Eerst draaien de tests; alleen als die slagen logt
  de job via SSH in op de server, checkt de exacte tag uit en herbouwt/herstart
  de Docker Compose-stack. Migraties draaien automatisch bij het starten van de
  app-container.

**Een release uitbrengen** (vanaf een al geteste `main`):

```bash
git tag v1.2.3
git push origin v1.2.3
```

**Benodigde repository-secrets** (Settings → Secrets and variables → Actions):

| Secret | Omschrijving |
|---|---|
| `VPS_HOST` | Hostname of IP van de server |
| `VPS_USER` | SSH-gebruiker |
| `VPS_SSH_KEY` | De **private** SSH-sleutel van die gebruiker (publieke helft in `~/.ssh/authorized_keys` op de server) |
| `VPS_APP_DIR` | Absoluut pad naar de uitgecheckte repo op de server |
| `VPS_PORT` | SSH-poort *(optioneel; standaard 22)* |

> De deploy gebruikt de GitHub-environment **`production`**; daar kun je later
> required reviewers of tag-restricties aan koppelen.

---

## Roadmap

Lopende en geplande verbeteringen staan in **`TODO.md`** — o.a. een
keukenscherm, visuele tafelindeling, QR-bestellen voor klanten en losse logins
per medewerker. De SaaS-fasering staat in `docs/MULTI_TENANT_DESIGN.md`.
