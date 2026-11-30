# TMIS (UniFyle)

Training and Extension Management Information System. A React web console (`client/`) and a Node/Express API (`server/`) on a Supabase Postgres database. Pilot agency: PRRI.

> **Group members: read this before you pull.** The app now reads and saves almost everything in the database, and the database is **shared by the whole team** (one Supabase project). Follow "First-time setup" below once, then "Every day".

---

## What changed in this update

- **Database.** The API uses Supabase Postgres (53+ tables). Tables are created by the server itself from the models in `server/components/models/`; there is no SQL file to run.
- **Register your agency works.** The public form saves the application and its documents; the Super Admin reviews it, and approving creates the agency and its first Agency Administrator.
- **Super Admin console is live:** applications, agencies, accounts, audit log and global settings.
- **Agency console is live:** settings, activities (and everything inside one: sessions, staffing, attendance, documents, feedback, outputs, reentry plans, certificates, reports), calendar, budget (with receipts), participants, messaging, dashboard, reports and notifications. See "What is real and what is sample data".
- **Activity status follows the dates** (Upcoming, Ongoing, Completed) and can be set by hand from the Activities list.
- **Before real use**, read "Production readiness": several services (email, file storage) still have to be connected and some settings changed.
- **Sessions.** Sign-in opens a session that lasts 24 hours; Sign out ends it on the server. The mobile app gets a refresh token.
- **Seed data.** `npm run db:seed` loads the former dummy data (PRRI, DA-BAR, CATC, activities, budget, participants, applications).

---

## Requirements

- **Node.js 20 or newer** (we tested on 24) and npm
- Access to the team's **Supabase** project (ask the group lead for the database password)
- Git

You do **not** need XAMPP or MySQL any more.

---

## First-time setup

Do these once, in order.

**1. Get the latest `main`**

```
git checkout main
git pull
```

**2. Server settings.** In `server/`, copy `.env.example` to `.env` and fill it in:

```
PORT=8000
NODE_ENV=development
DATABASE_URL=postgresql://postgres.oxbrsxirkmhwpooilnll:<database password>@aws-0-ap-northeast-1.pooler.supabase.com:5432/postgres
DATABASE_HOST=aws-0-ap-northeast-1.pooler.supabase.com
DATABASE_PORT=5432
DATABASE_NAME=postgres
DATABASE_USER=postgres.oxbrsxirkmhwpooilnll
JWT_SECRET=<any long random string>
SALT=10
ALLOWED_ORIGINS=http://localhost:5173
```

- `DATABASE_URL`: use the **Session pooler** string from Supabase (Project → Connect), exactly as above: host `aws-0-ap-northeast-1.pooler.supabase.com`, user `postgres.oxbrsxirkmhwpooilnll`. The direct host `db.oxbrsxirkmhwpooilnll.supabase.co` only works on IPv6 networks and fails on most others with `getaddrinfo ENOTFOUND`.
- `DATABASE_HOST`, `DATABASE_PORT`, `DATABASE_NAME`, `DATABASE_USER` are optional. When set, they replace that part of `DATABASE_URL`. The password always comes from `DATABASE_URL`.
- Special characters in the password (`@ : / # ? %`) must be percent-encoded, for example `@` becomes `%40`.
- Keep `PORT=8000`: the console forwards `/api` to port 8000 (`client/vite.config.js`).
- To make a `JWT_SECRET`:

```
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

`.env` is private to your computer and is never committed. Do not share your `JWT_SECRET` or the database password.

**3. Install**

```
cd server
npm install
cd ../client
npm install
```

The shared database already has its tables and the seed data, so you do not need to set it up again. If you ever point the server at a new, empty database, run `cd server && npm run db:setup` once: it creates the tables and loads the seed data.

---

## Every day

Open two terminals.

```
cd server && npm run dev       # API at http://localhost:8000 (restarts when you save)
cd client && npm run dev       # console at http://localhost:5173
```

The console forwards `/api` to the server, so you only open the console address. If the page says it cannot reach the server, the API terminal is not running.

**After every pull**, if the log shows changes in a `package.json`, run `npm install` in that folder. Database changes need nothing: on start, the server creates any new tables and brings existing ones up to date (`server/components/utils/migrations.js`).

**The database is shared.** Everything you add while testing (activities, applications, users) is seen by everyone, and deleting something deletes it for everyone. Test with records you can recognize, and clean them up afterwards.

---

## Accounts (development only)

| Role | Email | Password |
|---|---|---|
| Super Admin | `superadmin@gmail.com` | in `server/components/scripts/seedData.js` |
| Agency Administrator (PRRI) | `alexis.ramos@prri.gov.ph` | in `server/components/scripts/seedData.js` |
| Committee Member (PRRI) | `m.flores@prri.gov.ph` | in `server/components/scripts/seedData.js` |

The seed also creates DA-BAR and CATC administrators, more PRRI staff and sample participants. The full list is in `server/README.md`.

Passwords are stored hashed (bcrypt). **Change or delete these accounts before the system is used for real**, and never reuse a real password here.

To add more people, sign in as the Agency Administrator → **Agency settings → Users → Add user**. They get a temporary password (shown once, so copy it then) and choose their own at first sign-in.

---

## What is real and what is sample data

| Area | Status |
|---|---|
| Sign-in, change password, sessions, sign-out, mobile token refresh | Database |
| Register your agency (public form, documents) | Database. Documents are stored in `server/uploads/` |
| Super Admin: applications (review, approve, reject, request info), agencies, accounts, audit log, global settings | Database |
| Agency users, roles, default menus, per-person menus | Database |
| Agency settings: profile, branding (logo, cover, colors), participant categories, partners, funding sources | Database |
| Activities list, create activity, activity overview (details, objectives, outcomes, partners) | Database |
| Activity status | **Automatic** by default: Upcoming before the start date, Ongoing during the dates, Completed after (Philippine time). Agency Administrators and Committee Members change it from the **Actions** column of the Activities list: mark as ongoing, mark as completed, back to automatic, cancel, restore, schedule a draft. "Set by hand" shows under a status someone changed |
| Calendar plans and publishing, budget lines, actual costs (receipt file and remarks), annual budget | Database. Receipts are also listed in the activity's Documents |
| Participants registry, invitations, invite codes, notifications | Database |
| Inside an activity: days, sessions and materials, staffing, resources, documents and program flow file, attendance (check-ins, paper sheets, recording by staff), feedback forms and results, outputs, reentry plans, certificates (rules, release, uploaded files), report versions | Database, per activity. Files are stored in `server/uploads/` |
| Messaging (groups, direct messages, moderation), Reports page, Dashboard cards and trend chart, follower count | Database |
| AI report | Template text from the activity's real numbers. No AI service connected yet |

The seed fills activity "Rubber Production and Tapping Technology" (June 17–19, 2025) with sessions, staffing, attendance, feedback, reentry plans, outputs and two message groups, so every tab has something to show. Its document, output and plan files are not on disk, and neither are the seeded application documents in Super Admin → Applications: opening one shows a "This file is not available" page. Run `npm run db:seed` once after pulling to add it (it skips the activity if it already has sessions).

---

## Sign-in and sessions

Every sign-in opens a session (`user_session` table). Tokens carry the session, so signing out ends that one browser or phone only.

| Endpoint | Who | What |
|---|---|---|
| `POST /api/users/login` `{ email, password, client }` | anyone | `web`: sets an httpOnly cookie. `mobile`: answers `token` (24 h), `refreshToken` (30 days), `expiresIn`, `refreshExpiresIn` |
| `POST /api/users/refresh` `{ refreshToken }` | mobile | New `token` and `refreshToken`. Each refresh token works once; reusing an old one ends the session |
| `POST /api/users/logout` | anyone | Ends this session (cookie, `Authorization: Bearer`, or `{ refreshToken }`). Always answers 200 |
| `POST /api/users/logout-all` | signed in | Ends every session of the person (all browsers and phones) |
| `GET /api/users/verify` | signed in, any role | `{ valid, user, role, mustResetPassword, session }`. Use it to check a token, for example when the mobile app opens |
| `GET /api/users/me` | web console | Role, agency and menus. Participants get 403 (they use the mobile app) |
| `POST /api/users/change-password` | signed in | Keeps this session, signs out every other one |

- Access tokens expire after **24 hours** (web and mobile). The web console then returns to the sign-in page by itself.
- A suspended account is blocked on its next request, not when its token expires.
- A password reset by the Super Admin signs the person out everywhere.

---

## Production readiness

The system runs well for development and demos, but it is **not ready for real users yet**. This section lists everything that still has to be connected, configured or fixed before going live. Work through **1. Blockers** first: each one is a security or data-loss risk.

Status labels used below:
- **Missing**: no code yet; it has to be built.
- **Partly built**: the screens or tables exist, but the part that does the work is not connected.
- **Config only**: the code is ready; it needs the right setting on the production server.

### 1. Blockers (must be done before real use)

| # | Item | Status | What is true today | What to do |
|---|---|---|---|---|
| 1 | Generic resource endpoints | Missing | `/api/activities`, `/api/budget-items`, `/api/users` and the other standard endpoints (see `server/README.md`) only check that someone is signed in. Any signed-in person, including a participant, can read and change **every agency's** records through them. The console does not use them. | Remove them from `server.js`, or restrict them to the Super Admin. The console only needs `/api/users`, `/api/public`, `/api/workspace`, `/api/agency` and `/api/platform`. |
| 2 | Allowed origins (CORS) | Config only | When `ALLOWED_ORIGINS` is empty, the API accepts signed-in requests from **any website**. | Set `ALLOWED_ORIGINS` to the exact console address, for example `https://console.unifyle.ph`. Never leave it empty. |
| 3 | `NODE_ENV` | Config only | Unless `NODE_ENV=production`, every error answer includes the server's stack trace (file paths, code lines), and cookies are not marked `Secure`. | Set `NODE_ENV=production` on the production server. |
| 4 | HTTPS | Config only | In production the session cookie is `Secure` and `SameSite=None`, so sign-in only works over HTTPS. | Serve both the console and the API over HTTPS. |
| 5 | Database connection | Config only | `server/components/config/dbConnect.js` now takes everything from `DATABASE_URL` (the hard-coded pooler host was removed). | Use a **separate Supabase project** for production, never the team's development database, and give its **Session pooler** string as `DATABASE_URL`. |
| 6 | Development accounts | Config only | The seed creates accounts whose passwords are written in `server/components/scripts/seedData.js` (Super Admin, PRRI staff, sample participants). | Do **not** run `npm run db:seed` on the production database. Create the real Super Admin by hand with a strong password. |
| 7 | Secrets | Config only | `JWT_SECRET` signs every session. | Use a new random value (at least 48 bytes) for production, different from every development `.env`. Keep it only in the hosting provider's secret settings. |
| 8 | Sign-in protection | Missing | No limit on wrong passwords and no sign-in lockout. The Global settings "maximum attempts" and "lockout minutes" are saved but not used. | Add rate limiting (for example `express-rate-limit`) on `POST /api/users/login`, `POST /api/users/refresh` and the public Register your agency form, and enforce the lockout setting. |
| 9 | Security headers | Missing | No security headers are sent. | Add `helmet` in `server.js`. |
| 10 | File storage | Missing | Uploaded files (application documents, branding, activity documents, materials, receipts, certificates) are saved on the API server's own disk in `server/uploads/`. On most hosts (Render, Railway, containers) that disk is **wiped on every deploy or restart**, and files cannot be shared between two servers. | Connect cloud storage. See **2. Services to connect**. |
| 11 | Backups | Config only | Database backups depend on the Supabase plan. | Turn on daily backups (point-in-time recovery if possible), back up the file storage too, and test a restore once. |

### 2. Services to connect

These need an outside service and an account with it. Nothing below is wired up yet; the variable names are **proposals** (the code does not read them yet) so the team uses the same names when building them.

| Service | Status | Needed for | What exists today | Proposed setup |
|---|---|---|---|---|
| **Email** | Missing | Approval and rejection of agency applications, "request info", staff invitations with their temporary password, forgot password links, password resets, reentry and certificate reminders | No email library is installed. The console shows temporary passwords and messages on screen instead. The email templates in Super Admin → Global settings are saved but never sent. | A transactional provider (Resend, SendGrid, Mailgun, Amazon SES, or SMTP through Google Workspace). Add `utils/mailer.js` that fills the saved templates and sends them. Variables: `MAIL_PROVIDER`, `MAIL_API_KEY` (or `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`), `MAIL_FROM` (e.g. `UniFyle <no-reply@unifyle.ph>`). Set up SPF, DKIM and DMARC on the sending domain so mail does not land in spam. |
| **File storage** | Missing | Every uploaded file (see Blocker 10) | `server/components/utils/files.js` saves, reads and deletes files on local disk (`saveUpload`, `sendUpload`, `removeUpload`). Every upload goes through these three functions. | Supabase Storage (same provider as the database) or Amazon S3 / Cloudflare R2. Rewrite only those three functions. The database already stores a `file_ref` per file, so nothing else changes. Keep the bucket **private**; the API checks agency access and streams the file (or hands out short-lived signed links). Variables: `STORAGE_PROVIDER`, `STORAGE_BUCKET`, `STORAGE_URL`, `STORAGE_KEY`, `STORAGE_SECRET`. Move existing files from `server/uploads/` once. |
| **Virus scanning** (recommended) | Missing | Files uploaded by the public form and by participants | Only the file type (extension) and size are checked. | Scan uploads before storing them (e.g. ClamAV, or the storage provider's scanning). |
| **AI report drafting** | Partly built | The activity Report tab | Drafts are written from fixed templates filled with the activity's real totals (`client/src/lib/reportDraft.js`, `draftSections`). Only totals are used, never names. | Call an AI provider **from the server** (never put the key in the browser) with the same totals, and return the same section shape. Variables: `AI_PROVIDER`, `AI_API_KEY`, `AI_MODEL`. |
| **QR codes** | Partly built | Attendance check-in | Each session has a real token and short code. The picture shown in "Show QR code" is a stand-in, not a scannable code. | Add a QR library in the console (e.g. `qrcode`) to draw the session token, and the mobile check-in endpoint (see Mobile app below). |
| **Error monitoring and logs** (recommended) | Missing | Knowing when something breaks | Errors are only printed to the server console. | Sentry (or the host's log service) for the API and the console. Variable: `SENTRY_DSN`. |
| **Live messaging** (optional) | Partly built | Instant messages | Messaging refreshes every 5–15 seconds while the page is open. | Supabase Realtime or WebSockets, if instant delivery is needed. |

### 3. Environment settings for production

**Server** (set in the hosting provider, not in a committed file):

| Variable | Production value |
|---|---|
| `NODE_ENV` | `production` |
| `PORT` | The port the host gives (often set automatically) |
| `DATABASE_URL` | Connection string of the **production** Supabase project (pooler, port 6543, or direct 5432). See Blocker 5. |
| `JWT_SECRET` | New random value, at least 48 bytes |
| `SALT` | `12` (stronger password hashing; 10 is the development default) |
| `ALLOWED_ORIGINS` | The console's HTTPS address, exactly (comma-separated if more than one) |
| Email, storage, AI, monitoring | The variables proposed in section 2, once those are built |

**Console** (`client/.env.production`, read when building):

| Variable | Production value |
|---|---|
| `VITE_API_URL` | The API's address ending in `/api`, e.g. `https://api.unifyle.ph/api`. Or leave it out and serve the API under the console's own domain at `/api` (reverse proxy). That is **recommended**: some browsers block sign-in cookies between two different domains. |

The Vite `/api` proxy in `client/vite.config.js` only works with `npm run dev`. A production build needs `VITE_API_URL` or a reverse proxy.

**Global settings** (Super Admin → Global settings, after the first sign-in): review the email templates, the security values (password length, sign-in attempts, lockout) and the certificate defaults. Note that the security values, 2FA and certificate defaults are **saved but not enforced yet** (section 4).

### 4. Features still to build

**Agency console**

- Create activity, "Required documents" step: the files are checked but not uploaded.
- Deleting an activity, and editing a budget line after it is added (lines can be added, deleted and given an actual cost).
- Outcome tracking (progress against the expected outcomes) has no screen.
- Agency Administrators cannot see their own agency's audit log (only the Super Admin sees the audit log). Several changes are not logged yet: sessions, staffing, resources, feedback forms, certificate settings, messaging, categories, partners, funding sources, budget lines.

**Platform (Super Admin)**

- Security settings (minimum password length, 2FA, sign-in lockout, session length) are saved but not enforced. Sessions always last 24 hours.
- Certificate defaults are saved but not applied to new activities.
- Applicants cannot answer "Request info" (re-upload documents); they have to apply again.
- An agency created directly has no Agency Administrator, and there is no screen to assign one yet.
- Adding or removing platform administrators (Super Admins) from the console.
- Subscription plans and agency subscriptions (tables exist, no screens).

**Accounts and mobile app**

- Forgot password: the dialog only shows a confirmation; no reset link is sent (needs Email).
- The mobile app has no endpoints yet for participants: finishing their profile, redeeming invite codes, joining activities, QR check-in, answering feedback forms, submitting reentry plans and outputs, and downloading certificates. The tables exist, and the console already shows these records as soon as they are written.

**Quality**

- No automated tests. Before going live, add at least API tests for sign-in, agency access (one agency must never see another's data) and the activity workspace writes.

### 5. Go-live checklist

1. Fix Blockers 1, 5, 8 and 9 in code, and connect file storage (Blocker 10).
2. Connect email, then turn on the emails for applications, invitations and password resets.
3. Create a **new** Supabase project for production, turn on backups, and run `cd server && npm run db:schema` against it (**not** `db:seed` or `db:setup`).
4. Set the production environment variables (section 3). Check `NODE_ENV=production` and `ALLOWED_ORIGINS`.
5. Deploy the API and the console over HTTPS. Build the console with `cd client && npm run build` (output in `client/build/`).
6. Create the real Super Admin account, sign in, and review Global settings.
7. Test with a real agency: register it, approve it, sign in as its administrator, create an activity, upload a document, record an expense with a receipt, then **restart the API** and check the files still open.
8. Check the API refuses a request from an address not in `ALLOWED_ORIGINS`, and that an error answer has no `stack`.

---

## Project layout

```
client/                          React 19 + Vite + Tailwind v4
  src/components/pages/          Admin (agency console), Super_Admin (platform console, Register your agency), Public, Guest (login)
  src/components/settings/       Agency settings tabs
  src/components/activity/       Activity workspace tabs
  src/context/                   AuthContext (session), StoreProvider (agency workspace data),
                                 PlatformProvider (Super Admin data)
  src/lib/api.js                 the one function that calls the server
  src/lib/menus.js               the menu list
  src/data/platformData.js       Super Admin defaults (email templates to reset to, role names); no sample data is shown

server/                          Node + Express 5 + Supabase Postgres
  server.js                      app entry, mounts every router
  components/config/             .env values, database connection
  components/models/             one model per table; tables are created from these
  components/controller/         request handlers
  components/router/             routes
  components/middleware/         authentication (token + session), roles, agency access, errors
  components/utils/              Schema (model layer), sessions/tokens, file uploads, migrations, agency setup
  components/scripts/            migrate.js (db:schema), seed.js and seedData.js (db:seed)
  uploads/                       uploaded files (not committed)

docs/data-model/                 the data model: diagram, Word document, change notes, generator scripts
docs/references/db/              the older MySQL version of the schema and seed, for reference only
```

The three APIs the console uses are `server/components/controller/workspaceController.js` (agency console), `platformController.js` (Super Admin) and `publicController.js` (Register your agency). The full API is described in `server/README.md`.

---

## The database

- **Where it is:** one Supabase Postgres project shared by the team. The connection is set up in `server/components/config/dbConnect.js`; your `.env` only supplies `DATABASE_URL` (with the password).
- **Tables come from the models.** Each file in `server/components/models/` describes one table. When the server starts, every missing table is created, in dependency order.
- **Changing an existing table:** a model change does not alter a table that already exists. Also add a step to `server/components/utils/migrations.js` (for example `addColumn('agency', 'description', 'text')`). The steps run on every server start and with `npm run db:schema`, and are safe to run again, so everyone's server catches up by itself.
- **Data model documents:** `docs/data-model/` (diagram and Word document) describe the design. Keep them in step when you add or change tables. `docs/references/db/schema.sql` is the older MySQL version and is not used by the server.
- **Commands** (in `server/`):

| Command | What it does |
|---|---|
| `npm run db:schema` | Creates missing tables and applies the migration steps |
| `npm run db:seed` | Adds the seed data. Safe to run again: existing records are left alone |
| `npm run db:setup` | Both, for a new empty database |

---

## Working with git

- Do **not** commit directly to `main`. Make a branch for your work and open a pull request.
- **Never commit `server/.env`.** It is already ignored. Do not paste it into chat or screenshots.
- Git on Windows may warn "LF will be replaced by CRLF". That is harmless.
- Large changes to `docs/data-model/` (the `.docx`, `.png`, `.svg`) are generated files. Regenerate them with the scripts instead of editing them.

---

## Troubleshooting

| Problem | Fix |
|---|---|
| "Cannot reach the server" on the login page | The API is not running. Run `npm run dev` in `server/` |
| API says `JWT_SECRET is missing` | Create `server/.env` from `.env.example` and set `JWT_SECRET` |
| `getaddrinfo ENOTFOUND db.….supabase.co` | `DATABASE_URL` uses the direct host. Switch to the Session pooler string (see First-time setup, step 2) |
| `password authentication failed` / `ECONNREFUSED` | Check `DATABASE_URL` in `server/.env`: the password, the user `postgres.<project ref>`, and percent-encoding of special characters. Check your internet connection |
| "Cannot reach the server" although the API is running | `PORT` in `server/.env` must be `8000`, the port the console forwards to |
| `EADDRINUSE` on port 8000 or 5173 | Something is already running there (often your own earlier terminal). Close it. Vite moves to the next free port by itself |
| `Could not create table` or a column is missing | Restart the server, or run `cd server && npm run db:schema` |
| Login says the email or password is wrong | Check the accounts table above |
| Signed out by itself | The 24-hour session ended, you signed out on another tab, or your password was changed or reset. Sign in again |
| A page looks old after a pull | Hard refresh with Ctrl+F5, and sign in again. Sessions are cleared when you close the tab |
| A new tab in Settings is missing | Hard refresh (Ctrl+F5). The page was open while the code changed |

---

## More documents

- `docs/data-model/TMIS_Logical_Data_Model_v3.docx` — the full data model with every table explained
- `docs/data-model/CHANGES_v2_to_v3.md` — what changed in each revision of the model
- `docs/SUPERADMIN_PLAN.md` — the Super Admin plan
