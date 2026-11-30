# TMIS (UniFyle)

Training and Extension Management Information System. A React web console (`client/`) and a Node/Express API (`server/`) on a Supabase Postgres database. Pilot agency: PRRI.

> **Group members: read this before you pull.** The app now reads and saves almost everything in the database, and the database is **shared by the whole team** (one Supabase project). Follow "First-time setup" below once, then "Every day".

---

## What changed in this update

- **Database.** The API uses Supabase Postgres (53+ tables). Tables are created by the server itself from the models in `server/components/models/`; there is no SQL file to run.
- **Register your agency works.** The public form saves the application and its documents; the Super Admin reviews it, and approving creates the agency and its first Agency Administrator.
- **Super Admin console is live:** applications, agencies, accounts, audit log and global settings.
- **Agency console is mostly live:** settings (profile, branding, categories, partners, funding sources, users, roles), activities, calendar, budget, participants and notifications. See "What is real and what is sample data".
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
DATABASE_URL=postgresql://postgres:<database password>@db.oxbrsxirkmhwpooilnll.supabase.co:5432/postgres
JWT_SECRET=<any long random string>
SALT=10
ALLOWED_ORIGINS=http://localhost:5173
```

- `DATABASE_URL`: special characters in the password (`@ : / # ? %`) must be percent-encoded, for example `@` becomes `%40`.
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
| Calendar plans and publishing, budget lines, actual costs, annual budget | Database |
| Participants registry, invitations, invite codes, notifications | Database |
| Inside an activity: sessions, staffing, documents, resources, attendance, feedback, report, certificates, reentry plans, outputs | **Sample data.** The same demo content shows for every activity and changes are lost on reload |
| Messaging, Reports page, Dashboard attendance and reentry cards and trend chart | **Sample data** |
| AI report | Template text only. No AI service connected yet |

So if something you add "disappears" after a refresh, check the table: it is expected for the sample-data areas, not a bug.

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

## Not yet implemented

**Agency console**

- Activity workspace tabs: sessions and QR attendance, staffing per day, documents (upload and storage), resources, attendance sheets, feedback forms, responses and summaries, after-activity report and its versions, outputs and outcome tracking, reentry plans, certificate eligibility and release.
- Messaging: groups, members and messages.
- Reports page figures, and the Dashboard's average attendance, reentry-plan rate and trend chart.
- The agency's subscriber (follower) count on the About and public pages.
- Create activity, "Required documents" step: the files are checked but not uploaded.
- Activity program flow file: only its name and size are saved, not the file.
- Deleting an activity, and editing a budget line after it is added (lines can be added, deleted and given an actual cost).
- Receipt and remarks of an actual cost are not saved.
- Several screens use a fixed "today" of June 18, 2025 (`TODAY_ISO` in `client/src/data/mockData.js`).

**Platform (Super Admin)**

- Sending email. Approval, rejection, "needs info", invitations and password resets show a temporary password or a message on screen instead; the email templates in Global settings are saved but not used.
- Security settings (password length, 2FA, sign-in lockout, session length) are saved but not enforced. There is no sign-in lockout yet.
- Certificate defaults are saved but not applied to new activities.
- Applicants cannot answer "Request info" (re-upload documents); they have to apply again.
- An agency created directly has no Agency Administrator, and there is no screen to assign one yet.
- Adding or removing platform administrators (Super Admins) from the console.
- Subscription plans and agency subscriptions (tables exist, no screens).

**Accounts and mobile app**

- Forgot password: the dialog only shows a confirmation; no reset link is sent.
- Participants invited from the console get a placeholder account; finishing the profile, redeeming invite codes, and joining activities happen in the mobile app, which has no dedicated endpoints yet (QR attendance, feedback, reentry plans, outputs).

**Security and operations**

- The generic resource endpoints (`/api/activities`, `/api/budget-items`, ...) only check that someone is signed in, not which agency the record belongs to. The console uses the agency-scoped `/api/workspace`, `/api/agency` and `/api/platform` instead; the generic ones should be limited before real use.
- No rate limiting on sign-in or on the public Register your agency form.
- Uploaded files are kept on the server's disk (`server/uploads/`), not in cloud storage, so they stay on the machine running the API.
- No automated tests.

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
  src/data/                      former dummy data; only the parts still marked "Sample data" use it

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
| `password authentication failed` / `ECONNREFUSED` / `ENOTFOUND` | Check `DATABASE_URL` in `server/.env`: the password, and percent-encoding of special characters. Check your internet connection |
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
