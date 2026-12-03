# UniFyle (TMIS) API

REST API for UniFyle (TMIS), built with Express 5 and a Supabase Postgres database.

## Contents

- [Getting started](#getting-started)
- [Basics](#basics)
- [Authentication](#authentication)
- [Sessions, refresh and logout](#sessions-refresh-and-logout)
- [Errors](#errors)
- [Users](#users)
- [Standard resource endpoints](#standard-resource-endpoints)
- [Resource reference](#resource-reference)
- [Mobile app (participant) API](#mobile-app-participant-api)
- [Known limitations](#known-limitations)

## Getting started

Requires Node.js 18 or newer.

```bash
cd server
npm install
cp .env.example .env    # then fill in the values below
npm run dev             # starts the API with auto-reload (or: npm start)
```

### Environment variables (`server/.env`)

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | yes | Supabase connection string (Project > Connect). Special characters in the password (`@ : / # ? %`) must be percent-encoded. |
| `JWT_SECRET` | yes | Long random string used to sign login tokens. Generate one with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`. |
| `PORT` | no | Port to listen on. Default `8000`. |
| `NODE_ENV` | no | `development` (default) or `production`. In production, error responses hide stack traces and the login cookie is `Secure`. |
| `SALT` | no | bcrypt cost for password hashing. Default `10`. |
| `OFFLINE_CHECKIN_HOURS` | no | How long a check-in saved offline on a phone may wait before it is sent. Default `72`. |
| `ALLOWED_ORIGINS` | no | Comma-separated frontend URLs allowed to call the API with the login cookie (CORS with `credentials: true`). When empty, every origin is allowed, which is only meant for development. |

### Database

You do not need to create tables by hand. When the server starts, each model checks its table and creates it if it is missing (like Mongoose's `autoCreate`). Tables are created in dependency order, so a table always comes after the tables it references.

| Command | What it does |
|---|---|
| `npm run db:schema` | Creates any missing tables and brings existing ones up to date, without starting the server. |
| `npm run db:seed` | Adds starter data. Safe to run again: existing records are left as they are. |
| `npm run db:setup` | Both of the above. |
| `npm run db:reset-mobile` | Deletes the participant app's sample activities and the sample participant's records, then seeds them again, so their dates are around today. Stop the server first (the database pooler allows few connections). |

The seed loads the web console's former dummy data (`components/scripts/seedData.js`): the PRRI, DA-BAR and CATC agencies with their built-in roles and default lists, four agency applications, PRRI's partners, funding sources, activities, budget lines and actual costs, calendar plans, participants, invite codes and notifications. These **development-only** accounts are created. Change their passwords or delete them before real use.

| Account | Email | Password |
|---|---|---|
| Super Admin | `superadmin@gmail.com` | `12345678` |
| Agency Administrator (PRRI) | `alexis.ramos@prri.gov.ph` | `Prri-Admin-2026` |
| Committee Member (PRRI) | `m.flores@prri.gov.ph` | `Prri-Committee-2026` |
| Resource Person (PRRI), Committee Member (DA-BAR) | `a.lucero@prri.gov.ph` | `Unifyle-Demo-2026` |
| Agency Administrator (DA-BAR) | `rina.mercado@dabar.gov.ph` | `Unifyle-Demo-2026` |
| Agency Administrator (CATC) | `jmacaraeg@catc.gov.ph` | `Unifyle-Demo-2026` |
| Participants (mobile app), e.g. | `juan.delacruz@email.com` | `Participant-2026` |
| Sample participant of the mobile app | `ronaldrichards@gmail.com` | `Participant-2026` |
| Agency Administrators of the mobile app's sample agencies (MAES, PCA, BFAR, DA-RFO9, WMSU, DOST-IX, ATI-RTC9, LHCB) | see `components/scripts/seedMobile.js` | `Unifyle-Demo-2026` |

The mobile app's sample data (`components/scripts/seedMobile.js`) adds those agencies, 16 activities with sessions, materials (sample PDFs in `uploads/sample-mobile/`), feedback forms, group chats and notifications, all dated around the day you seed. The sample participant is a member of PRRI, MAES, PCA and BFAR, has a pending invitation from DA-BAR and lost access to LHCB. Codes to try in the app:

| Code | What happens |
|---|---|
| `WMSU-3XT1`, `DARFO9-4K7Q`, `DOST9-8M2P`, `ATI9-5R6D` | Invitation codes: join that agency (WMSU asks for a participant category). |
| `OLD-0001` | An expired invitation code. |
| `PRRI-BW01` | Activity code: registers for an upcoming PRRI activity. |
| `DOST9-FP04` | Activity code of a full activity. |

The sample application documents are listed but have no file on the server, so opening one answers `404`.

`npm run db:schema` (and every server start) also brings tables that already existed up to date with their models (`components/utils/migrations.js`). Uploaded files are kept in `server/uploads/` (not committed).

### Web console endpoints

Besides the standard resource endpoints below, the web console uses three feature APIs that answer in the console's own shapes:

| Base | Who | What |
|---|---|---|
| `/api/public` | anyone | `POST /applications` (Register your agency, documents as base64 data URLs), `GET /registration-rules`, `GET /files/branding/:name` |
| `/api/platform` | Super Admin | `GET /state`; decide applications (approving creates the agency and its first Agency Administrator and returns a one-time temporary password); create, suspend and reactivate agencies; suspend accounts and memberships; reset passwords; global settings |
| `/api/workspace` | agency staff (writes: Agency Administrator, some also Committee Member) | `GET /state`; profile, branding, participant categories, partners, funding sources, calendar plans, publishing, annual budget, activities with details and partners, budget lines and actual costs, participant invitations, invite codes, notifications, follower count, per-activity analytics (Dashboard, Reports) |
| `/api/workspace/activities/:id` | agency staff; writes follow the person's role **in that activity** (Staffing tab), the Agency Administrator may do everything | `GET /workspace` (everything inside one activity); days, sessions and their materials, staffing, resources, documents, paper attendance sheets, check-ins recorded by staff, feedback forms (with feedback results), reentry reminders, certificate settings, release and files, report versions and sections. Every write answers with the fresh workspace. Code: `controller/activityWorkspaceController.js` |
| `/api/workspace/files/:kind/:id` | agency staff | a stored file (`material`, `document`, `output`, `reentry`, `certificate`); opens in the browser, `?download=1` downloads it |
| `/api/workspace/messaging` | agency staff | conversations, one conversation (`GET /:gid`, marks it read), new group, direct message, send, posting rules, silence or remove members, delete. Code: `controller/messagingController.js` |
| `/api/mobile` | participants (mobile app) | See [Mobile app (participant) API](#mobile-app-participant-api). |

Missing tables are created automatically, but a model change does **not** alter a table that already exists. For that, add a step to `components/utils/migrations.js` (for example `addColumn('agency', 'description', 'text')`). The steps run on every server start and with `npm run db:schema`, and each one is safe to run again, so teammates' databases catch up by themselves.

## Basics

- **Base URL:** `http://localhost:8000/api` (the port is `PORT` from `.env`).
- **Format:** request and response bodies are JSON. Send `Content-Type: application/json`. Bodies larger than 1 MB are rejected, except on `/api/public` (40 MB, application documents) and `/api/workspace` (16 MB: branding images, and activity documents up to 10 MB each), which carry files as base64 data URLs.
- **Field names** are `snake_case`, exactly as in the [resource reference](#resource-reference).
- **IDs** are auto-increment integers assigned by the database. An `id` sent in a request body is ignored. Two resources use a different key: [`/api/participant-profiles`](#apiparticipant-profiles) uses `user_id` and [`/api/platform-settings`](#apiplatform-settings) uses `key`.
- **Dates:** date-time fields are ISO 8601 strings (`2026-11-22T12:29:27.000Z`). Date-only fields use `YYYY-MM-DD` and time fields use `HH:MM`.
- **JSON fields** (for example `agency.values` or `platform_setting.value`) take any JSON value: an object, array, string, number or boolean.
- **Health check:** `GET /api/health` returns `200 {"status":"OK"}`. It needs no login.

## Authentication

Every endpoint needs a logged-in user except `GET /api/health`, `POST /api/users/register`, `POST /api/users/login`, `POST /api/users/refresh`, `POST /api/users/logout` and everything under `/api/public`.

A signed-in request is accepted only when its token is valid **and** its session is still open (not signed out, not expired) **and** the account is not suspended. Suspending an account therefore takes effect on its next request.

### Logging in

`POST /api/users/login` with an email (or contact number), the password, and the kind of client:

```json
{
  "email": "superadmin@gmail.com",
  "password": "12345678",
  "client": "mobile"
}
```

| Field | Required | Notes |
|---|---|---|
| `email` or `contact` | one of them | If both are sent, `email` is used. |
| `password` | yes | |
| `client` | yes | `web` or `mobile`. Anything else returns `400 Invalid client type`. |

**`"client": "mobile"`:** the tokens come back in the response body. `token` is valid for **24 hours**; `refreshToken` gets a new one (see [Sessions, refresh and logout](#sessions-refresh-and-logout)).

```json
{
  "message": "Login successful",
  "user": { "id": 1, "email": "superadmin@gmail.com", "first_name": "Elena", "last_name": "Cruz", "is_super_admin": true, "...": "..." },
  "token": "eyJhbGciOiJIUzI1NiIs...",
  "refreshToken": "eyJhbGciOiJIUzI1NiIs...",
  "expiresIn": 86400,
  "refreshExpiresIn": 2592000
}
```

Send it on every request:

```
Authorization: Bearer eyJhbGciOiJIUzI1NiIs...
```

**`"client": "web"`:** the token is set as an `httpOnly` cookie named `token`, valid for **24 hours**. The response body has `message`, `user`, `session` (the console's role, agency and menus) and `mustResetPassword`, but no `token`. Participants and people without an agency get `403` here; they sign in on the mobile app. The browser sends the cookie automatically; use `credentials: 'include'` with `fetch` (or `withCredentials: true` with axios).

Login errors:

| Status | Message | When |
|---|---|---|
| 400 | `Email or contact is required` / `Password is required` / `Client is required` / `Invalid client type` | A field is missing or `client` is not `web` or `mobile`. |
| 401 | `Invalid credentials` | No account with that email or contact, or the password is wrong. |
| 403 | `Account is suspended` | The user's `status` is `suspended`. |

A successful login opens a session (a row in `user_session`) and updates the user's `last_sign_in_at`.

### Roles

The token carries a `role`:

| Role | Who |
|---|---|
| `Super Admin` | Users with `is_super_admin = true`. |
| `User` | Everyone else. |

Most resources are open to any logged-in user. A few are limited to the Super Admin; the [resource reference](#resource-reference) shows the access rule for each one.

No endpoint can make someone a Super Admin. Set `is_super_admin` to `true` for that user in the Supabase table editor, or use the seeded Super Admin account.

### Authentication errors

| Status | Body | When |
|---|---|---|
| 401 | `{"success": false, "message": "Authentication required"}` | No token was sent. |
| 401 | `{"success": false, "message": "Invalid or expired token."}` | The token is invalid or has expired (24 hours). Refresh it (mobile) or log in again. |
| 401 | `{"success": false, "message": "Your session has ended. Sign in again."}` | The session was signed out (`logout`, `logout-all`), its password was changed on another device or reset by the Super Admin, or an old refresh token was reused. |
| 403 | `{"success": false, "message": "Account is suspended"}` | The account was suspended. |
| 403 | `{"message": "Access denied"}` | Logged in, but the endpoint needs the Super Admin role. |

## Sessions, refresh and logout

Every login opens a session for that browser or phone. Tokens carry the session id, so signing out ends that one session only.

| Method | Path | Access | Description |
|---|---|---|---|
| `POST` | `/api/users/refresh` | Public (mobile) | Body `{ "refreshToken": "..." }`. Answers new `token`, `refreshToken`, `expiresIn`, `refreshExpiresIn`. |
| `POST` | `/api/users/logout` | Public | Ends the current session: the web cookie, the `Authorization: Bearer` token, or `{ "refreshToken": "..." }` in the body. Clears the cookie. Always `200 {"message": "Logged out"}`, even if the session had already ended. |
| `POST` | `/api/users/logout-all` | Logged in | Ends every session of the person (all browsers and phones). Answers `{ "message": "Signed out everywhere", "sessions": 3 }`. |
| `GET` | `/api/users/verify` | Logged in, any role | Checks the token. Answers `{ "valid": true, "user": {...}, "role": "User", "mustResetPassword": false, "session": { "id", "client", "startedAt", "expiresAt" } }`. Use it when the mobile app opens. |
| `GET` | `/api/users/me` | Logged in (web console) | The console's `session`: role, agency and menus. Participants get `403`. |
| `POST` | `/api/users/change-password` | Logged in | Body `{ "current": "...", "next": "..." }` (at least 8 characters). Keeps this session and signs out every other one; also clears `must_reset_password`. |

How the tokens behave:

- **Access token** (`token`, and the web cookie): 24 hours. Send it as `Authorization: Bearer <token>` on mobile.
- **Refresh token** (mobile only): the session stays open for 30 days after the last refresh. Each refresh answers a **new** refresh token and the previous one stops working. Sending an old refresh token again ends the whole session (it means the token was copied), so always keep the latest one.
- A suspended account, a password reset by the Super Admin, `logout-all`, or a password change on another device all end the session; the next request answers `401` or `403`.

Typical mobile flow:

```
1. POST /api/users/login   { email, password, client: "mobile" }   -> store token + refreshToken
2. Call the API with       Authorization: Bearer <token>
3. On 401 "Invalid or expired token."  POST /api/users/refresh { refreshToken }  -> store both new tokens, retry
4. If refresh answers 401, send the person back to the login screen
5. Sign out:               POST /api/users/logout  { refreshToken }  (with the Bearer header) -> delete both tokens
```

## Errors

Errors use this shape:

```json
{
  "success": false,
  "message": "type must be one of: government, academic, private, non_profit",
  "details": { "type": "type must be one of: government, academic, private, non_profit" }
}
```

- `details` is only present when there is more to say. For validation errors it is an object with one message per field. For database errors it is the database's explanation, for example `"Key (email)=(ana@test.org) already exists."`.
- Outside production, responses also include a `stack` field for debugging.

| Status | Meaning |
|---|---|
| 400 | Invalid input: a required field is missing, a value is the wrong type or not in its allowed list, a string is too long, an id in the URL is not a number, or the JSON body cannot be parsed (`Invalid JSON payload`). |
| 401 | Not logged in, or the token is invalid or expired. |
| 403 | Logged in, but not allowed (wrong role or suspended account). |
| 404 | The record does not exist (`Agency not found`), or the route does not exist (`Route not found: GET /api/nope`). |
| 409 | Conflict: a unique field is already taken (`Record already exists`), a referenced record does not exist, or a record cannot be deleted because other records still use it (`A related record does not exist, or this record is still used by other records`). |
| 500 | Unexpected server error. |

## Users

Base path: `/api/users`

| Method | Path | Access | Description |
|---|---|---|---|
| `POST` | `/api/users/register` | Public | Create an account. |
| `POST` | `/api/users/login` | Public | Log in. See [Logging in](#logging-in). |
| `POST` | `/api/users/refresh` | Public (mobile) | New tokens. See [Sessions, refresh and logout](#sessions-refresh-and-logout). |
| `POST` | `/api/users/logout` | Public | End this session. |
| `POST` | `/api/users/logout-all` | Any logged-in user | End every session of this person. |
| `GET` | `/api/users/verify` | Any logged-in user | Check the token; who it belongs to. |
| `GET` | `/api/users/me` | Any logged-in user (web console) | Role, agency and menus. |
| `POST` | `/api/users/change-password` | Any logged-in user | Change the password. |
| `GET` | `/api/users/:id` | Any logged-in user | Get one user. |
| `GET` | `/api/users` | Super Admin | List all users. |
| `DELETE` | `/api/users/:id` | Super Admin | Delete a user. Returns the deleted user. |

There is no endpoint for updating a user yet.

### `POST /api/users/register`

```json
{
  "email": "ana@example.org",
  "password": "at-least-8-chars",
  "first_name": "Ana",
  "last_name": "Reyes",
  "middle_name": "Santos",
  "contact": "09171234567"
}
```

| Field | Required | Notes |
|---|---|---|
| `email` | yes | Valid email, max 255 characters. Stored lowercase, so `Ana@Example.org` and `ana@example.org` are the same account. |
| `password` | yes | At least 8 characters. Stored as a bcrypt hash. |
| `first_name`, `last_name` | yes | Max 100 characters each. |
| `middle_name`, `contact` | no | Max 100 characters each. |

New accounts start with `status: "active"`, `is_super_admin: false` and `must_reset_password: false`.

Returns `201` with the created user. Returns `409 Email already exists` if the email is taken.

### User object

Every user endpoint returns users in this shape. The password is never included.

```json
{
  "id": 1,
  "email": "ana@example.org",
  "first_name": "Ana",
  "middle_name": "Santos",
  "last_name": "Reyes",
  "contact": "09171234567",
  "status": "active",
  "is_super_admin": false,
  "must_reset_password": false,
  "last_sign_in_at": "2026-11-22T12:30:00.000Z",
  "created_at": "2026-11-22T12:29:27.000Z"
}
```

`status` is `active` or `suspended`. Suspended users cannot log in, and their open sessions stop working.

## Standard resource endpoints

Every resource in the [resource reference](#resource-reference) has the same five endpoints. Replace `/api/agencies` with the resource's base path:

| Method | Path | Description | Success |
|---|---|---|---|
| `GET` | `/api/agencies` | List **all** records. | `200` with an array |
| `GET` | `/api/agencies/:id` | Get one record. | `200` with the record |
| `POST` | `/api/agencies` | Create a record. | `201` with the created record |
| `PUT` | `/api/agencies/:id` | Update a record. | `200` with the updated record |
| `DELETE` | `/api/agencies/:id` | Delete a record. | `200` with the deleted record |

`GET`, `PUT` and `DELETE` on an id that does not exist return `404` (for example `Agency not found`).

**Creating**

- Send the fields from the resource's table. Fields marked **yes** are required; fields with a default can be left out.
- Fields marked **auto** are filled in by the server. Anything sent for them is ignored or overwritten.
- `created_by` is always set to the logged-in user, whatever the request body says.
- Fields not listed for the resource are ignored.

```http
POST /api/agencies
Authorization: Bearer <token>
Content-Type: application/json

{
  "name": "Department of Agriculture Region 1",
  "short_name": "DA-R1",
  "type": "government",
  "region": "Ilocos",
  "brand_color": "#0a7f5a"
}
```

**Updating**

- `PUT` is a **partial** update: send only the fields you want to change. Fields you leave out keep their current values.
- `updated_by` is set to the logged-in user and `updated_at` to the current time.
- `id`, `created_by` and the record's primary key cannot be changed.
- To clear an optional field, send `null`.

```http
PUT /api/agencies/1
Authorization: Bearer <token>
Content-Type: application/json

{ "region": "Region I" }
```

**Deleting**

A record that other records still point to cannot be deleted; this returns `409`. Delete or reassign those records first. The exception is fields noted as *deleted together with its parent*: those child records are removed automatically when their parent is deleted.

## Resource reference

How to read the tables:

- **Required:** **yes** means it must be sent when creating. **auto** means the server fills it in. **no** means it has a default. Empty means optional (`null` when not sent).
- **id of a `table`** means the value must be the `id` of an existing record in that table (for example `agency_id: 3`). If it does not exist the request fails with `409`.

**Resources by area:**

- **Platform:** [`/api/agency-applications`](#apiagency-applications) [`/api/application-documents`](#apiapplication-documents) [`/api/audit-logs`](#apiaudit-logs) [`/api/platform-default-items`](#apiplatform-default-items) [`/api/subscription-plans`](#apisubscription-plans) [`/api/platform-settings`](#apiplatform-settings) 
- **Agencies, people & access:** [`/api/agencies`](#apiagencies) [`/api/participant-profiles`](#apiparticipant-profiles) [`/api/agency-roles`](#apiagency-roles) [`/api/participant-categories`](#apiparticipant-categories) [`/api/agency-memberships`](#apiagency-memberships) [`/api/role-menus`](#apirole-menus) [`/api/membership-menus`](#apimembership-menus) [`/api/invitations`](#apiinvitations) [`/api/invitation-redemptions`](#apiinvitation-redemptions) [`/api/agency-followers`](#apiagency-followers) [`/api/agency-subscriptions`](#apiagency-subscriptions) [`/api/notifications`](#apinotifications) 
- **Planning & agency setup:** [`/api/activity-types`](#apiactivity-types) [`/api/partner-agencies`](#apipartner-agencies) [`/api/funding-sources`](#apifunding-sources) [`/api/budget-categories`](#apibudget-categories) [`/api/document-types`](#apidocument-types) [`/api/annual-budgets`](#apiannual-budgets) [`/api/calendar-entries`](#apicalendar-entries) 
- **Activities & participants:** [`/api/activities`](#apiactivities) [`/api/activity-objectives`](#apiactivity-objectives) [`/api/activity-outcomes`](#apiactivity-outcomes) [`/api/activity-partners`](#apiactivity-partners) [`/api/staffing`](#apistaffing) [`/api/registrations`](#apiregistrations) [`/api/certificate-rules`](#apicertificate-rules) [`/api/certificates`](#apicertificates) 
- **Sessions, attendance & feedback:** [`/api/sessions`](#apisessions) [`/api/attendance`](#apiattendance) [`/api/materials`](#apimaterials) [`/api/documents`](#apidocuments) [`/api/feedback-questions`](#apifeedback-questions) [`/api/feedback`](#apifeedback) [`/api/feedback-answers`](#apifeedback-answers) [`/api/session-feedback-summaries`](#apisession-feedback-summaries) [`/api/activity-feedback-summaries`](#apiactivity-feedback-summaries) 
- **Budget & resources:** [`/api/budget-items`](#apibudget-items) [`/api/actual-costs`](#apiactual-costs) [`/api/resources`](#apiresources) 
- **Outputs & reports:** [`/api/reentry-plans`](#apireentry-plans) [`/api/output-submissions`](#apioutput-submissions) [`/api/activity-reports`](#apiactivity-reports) [`/api/activity-report-sections`](#apiactivity-report-sections) 
- **Messaging:** [`/api/message-groups`](#apimessage-groups) [`/api/group-members`](#apigroup-members) [`/api/messages`](#apimessages)

### Platform

#### `/api/agency-applications`

Agency application · table `agency_application` · Any logged-in user

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | integer | auto | Assigned by the database. Ignored if sent. |
| `agency_id` | integer |  | id of a `agency` |
| `reviewed_by` | integer |  | id of a `user` |
| `agency_name` | string (max 255) | yes |  |
| `acronym` | string (max 32) | yes |  |
| `agency_type` | string (max 32) | yes |  |
| `region` | string (max 64) | yes |  |
| `contact_first_name` | string (max 100) | yes |  |
| `contact_middle_name` | string (max 100) |  |  |
| `contact_last_name` | string (max 100) | yes |  |
| `contact_email` | string (max 255) | yes | valid email, stored lowercase |
| `contact_phone` | string (max 32) | yes |  |
| `status` | string (max 32) | no | default `"pending"`; one of: `pending`, `under_review`, `needs_info`, `approved`, `rejected` |
| `reason` | string |  |  |
| `submitted_at` | date-time (ISO 8601) | yes |  |
| `reviewed_at` | date-time (ISO 8601) |  |  |

#### `/api/application-documents`

Application document · table `application_document` · Any logged-in user

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | integer | auto | Assigned by the database. Ignored if sent. |
| `application_id` | integer | yes | id of a `agency_application`; deleted together with its parent |
| `doc_kind` | string (max 32) | yes | one of: `auth_letter`, `entity_proof`, `valid_id`, `moa` |
| `doc_label` | string (max 100) |  | which document was uploaded, e.g. `Endorsement letter` |
| `file_name` | string (max 255) | yes |  |
| `file_ref` | string (max 500) | yes |  |
| `size_bytes` | integer | yes |  |

#### `/api/audit-logs`

Audit log · table `audit_log` · Super Admin only

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | integer | auto | Assigned by the database. Ignored if sent. |
| `agency_id` | integer |  | id of a `agency` |
| `action` | string (max 64) | yes |  |
| `target_type` | string (max 32) | yes |  |
| `target_label` | string (max 255) | yes |  |
| `detail` | string |  |  |
| `created_at` | date-time (ISO 8601) | auto | defaults to now |
| `created_by` | integer | auto | set to the logged-in user |
| `updated_at` | date-time (ISO 8601) | auto | set automatically on update |
| `updated_by` | integer | auto | set to the logged-in user on update |

#### `/api/platform-default-items`

Platform default item · table `platform_default_item` · Read: any logged-in user · Create / update / delete: Super Admin

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | integer | auto | Assigned by the database. Ignored if sent. |
| `kind` | string (max 32) | yes | one of: `activity_type`, `document_type`, `budget_category` |
| `name` | string (max 255) | yes |  |
| `sort_order` | integer | no | default `0` |
| `created_at` | date-time (ISO 8601) | auto | defaults to now |
| `created_by` | integer | auto | set to the logged-in user |
| `updated_at` | date-time (ISO 8601) | auto | set automatically on update |
| `updated_by` | integer | auto | set to the logged-in user on update |

The combination `kind` + `name` must be unique.

#### `/api/subscription-plans`

Subscription plan · table `subscription_plan` · Read: any logged-in user · Create / update / delete: Super Admin

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | integer | auto | Assigned by the database. Ignored if sent. |
| `code` | string (max 32) | yes | unique |
| `name` | string (max 100) | yes |  |
| `description` | string |  |  |
| `price` | decimal (12,2) | yes |  |
| `currency` | string (max 3) | yes |  |
| `billing_period` | string (max 16) | yes | one of: `free`, `monthly`, `yearly` |
| `max_participants` | integer |  |  |
| `max_storage_mb` | integer |  |  |
| `features` | JSON |  |  |
| `is_active` | boolean | no | default `false` |
| `created_at` | date-time (ISO 8601) | auto | defaults to now |
| `created_by` | integer | auto | set to the logged-in user |
| `updated_at` | date-time (ISO 8601) | auto | set automatically on update |
| `updated_by` | integer | auto | set to the logged-in user on update |

#### `/api/platform-settings`

Platform setting · table `platform_setting` · Read: any logged-in user · Create / update / delete: Super Admin · `:id` is the `key`

| Field | Type | Required | Notes |
|---|---|---|---|
| `key` | string (max 64) | yes | primary key (used as `:id` in the URL) |
| `value` | JSON | yes |  |
| `created_at` | date-time (ISO 8601) | auto | defaults to now |
| `created_by` | integer | auto | set to the logged-in user |
| `updated_at` | date-time (ISO 8601) | auto | set automatically on update |
| `updated_by` | integer | auto | set to the logged-in user on update |

### Agencies, people & access

#### `/api/agencies`

Agency · table `agency` · Any logged-in user

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | integer | auto | Assigned by the database. Ignored if sent. |
| `name` | string (max 255) | yes | unique |
| `short_name` | string (max 32) | yes | unique |
| `type` | string (max 32) | yes | one of: `government`, `academic`, `private`, `non_profit` |
| `region` | string (max 64) | yes |  |
| `status` | string (max 20) | no | default `"active"`; one of: `active`, `suspended` |
| `mission` | string |  |  |
| `vision` | string |  |  |
| `mandate` | string |  |  |
| `values` | JSON |  |  |
| `contact_email` | string (max 255) |  | valid email, stored lowercase |
| `logo_url` | string (max 500) |  |  |
| `cover_url` | string (max 500) |  |  |
| `brand_color` | string (max 20) | yes |  |
| `description` | string |  | short description (Settings → Branding) |
| `brand` | JSON |  | brand colors: `{ preset, h, s, l, tint }` |
| `welcomed_at` | date-time (ISO 8601) |  |  |
| `created_at` | date-time (ISO 8601) | auto | defaults to now |
| `created_by` | integer | auto | set to the logged-in user |
| `updated_at` | date-time (ISO 8601) | auto | set automatically on update |
| `updated_by` | integer | auto | set to the logged-in user on update |

#### `/api/participant-profiles`

Participant profile · table `participant_profile` · Any logged-in user · `:id` is the `user_id`

| Field | Type | Required | Notes |
|---|---|---|---|
| `user_id` | integer | yes | primary key (used as `:id` in the URL); id of a `user`; deleted together with its parent |
| `sex` | string (max 16) |  |  |
| `birth_date` | date (`YYYY-MM-DD`) |  |  |
| `province` | string (max 100) |  |  |
| `municipality` | string (max 100) |  |  |
| `avatar_url` | string (max 500) |  |  |
| `onboarded_at` | date-time (ISO 8601) |  |  |

#### `/api/agency-roles`

Agency role · table `agency_role` · Any logged-in user

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | integer | auto | Assigned by the database. Ignored if sent. |
| `agency_id` | integer | yes | id of a `agency` |
| `name` | string (max 100) | yes |  |
| `data_access` | string (max 32) | yes | one of: `all_records`, `assigned_activities`, `assigned_sessions` |
| `is_system` | boolean | no | default `false` |
| `created_at` | date-time (ISO 8601) | auto | defaults to now |
| `created_by` | integer | auto | set to the logged-in user |
| `updated_at` | date-time (ISO 8601) | auto | set automatically on update |
| `updated_by` | integer | auto | set to the logged-in user on update |

The combination `agency_id` + `name` must be unique.

#### `/api/participant-categories`

Participant category · table `participant_category` · Any logged-in user

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | integer | auto | Assigned by the database. Ignored if sent. |
| `agency_id` | integer | yes | id of a `agency` |
| `name` | string (max 255) | yes |  |
| `archived` | boolean | no | default `false` |
| `created_at` | date-time (ISO 8601) | auto | defaults to now |
| `created_by` | integer | auto | set to the logged-in user |
| `updated_at` | date-time (ISO 8601) | auto | set automatically on update |
| `updated_by` | integer | auto | set to the logged-in user on update |

The combination `agency_id` + `name` must be unique.

#### `/api/agency-memberships`

Agency membership · table `agency_membership` · Any logged-in user

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | integer | auto | Assigned by the database. Ignored if sent. |
| `agency_id` | integer | yes | id of a `agency` |
| `user_id` | integer | yes | id of a `user` |
| `role_id` | integer | yes | id of a `agency_role` |
| `category_id` | integer |  | id of a `participant_category` |
| `affiliation` | string (max 255) |  |  |
| `status` | string (max 20) | no | default `"invited"`; one of: `invited`, `pending`, `active`, `suspended` |
| `joined_at` | date-time (ISO 8601) | yes |  |
| `created_at` | date-time (ISO 8601) | auto | defaults to now |
| `created_by` | integer | auto | set to the logged-in user |
| `updated_at` | date-time (ISO 8601) | auto | set automatically on update |
| `updated_by` | integer | auto | set to the logged-in user on update |

The combination `agency_id` + `user_id` must be unique.

#### `/api/role-menus`

Role menu · table `role_menu` · Any logged-in user

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | integer | auto | Assigned by the database. Ignored if sent. |
| `agency_id` | integer | yes | id of a `agency` |
| `role_id` | integer | yes | id of a `agency_role`; deleted together with its parent |
| `menu_key` | string (max 32) | yes | one of: `dashboard`, `calendar`, `activities`, `participants`, `budget`, `reports`, `messaging`, `about`, `settings` |
| `created_at` | date-time (ISO 8601) | auto | defaults to now |
| `created_by` | integer | auto | set to the logged-in user |
| `updated_at` | date-time (ISO 8601) | auto | set automatically on update |
| `updated_by` | integer | auto | set to the logged-in user on update |

The combination `role_id` + `menu_key` must be unique.

#### `/api/membership-menus`

Membership menu · table `membership_menu` · Any logged-in user

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | integer | auto | Assigned by the database. Ignored if sent. |
| `agency_id` | integer | yes | id of a `agency` |
| `membership_id` | integer | yes | id of a `agency_membership`; deleted together with its parent |
| `menu_key` | string (max 32) | yes |  |
| `is_enabled` | boolean | no | default `false` |
| `created_at` | date-time (ISO 8601) | auto | defaults to now |
| `created_by` | integer | auto | set to the logged-in user |
| `updated_at` | date-time (ISO 8601) | auto | set automatically on update |
| `updated_by` | integer | auto | set to the logged-in user on update |

The combination `membership_id` + `menu_key` must be unique.

#### `/api/invitations`

Invitation · table `invitation` · Any logged-in user

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | integer | auto | Assigned by the database. Ignored if sent. |
| `agency_id` | integer | yes | id of a `agency` |
| `code` | string (max 64) | yes | unique |
| `role_id` | integer |  | id of a `agency_role` |
| `category_id` | integer |  | id of a `participant_category` |
| `affiliation` | string (max 255) |  |  |
| `expires_at` | date-time (ISO 8601) | yes |  |
| `max_uses` | integer | yes |  |
| `created_at` | date-time (ISO 8601) | auto | defaults to now |
| `created_by` | integer | auto | set to the logged-in user |
| `updated_at` | date-time (ISO 8601) | auto | set automatically on update |
| `updated_by` | integer | auto | set to the logged-in user on update |

#### `/api/invitation-redemptions`

Invitation redemption · table `invitation_redemption` · Any logged-in user

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | integer | auto | Assigned by the database. Ignored if sent. |
| `invitation_id` | integer | yes | id of a `invitation`; deleted together with its parent |
| `user_id` | integer | yes | id of a `user` |
| `redeemed_at` | date-time (ISO 8601) | yes |  |

The combination `invitation_id` + `user_id` must be unique.

#### `/api/agency-followers`

Agency follower · table `agency_follower` · Any logged-in user

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | integer | auto | Assigned by the database. Ignored if sent. |
| `agency_id` | integer | yes | id of a `agency` |
| `user_id` | integer | yes | id of a `user` |
| `followed_at` | date-time (ISO 8601) | yes |  |

The combination `agency_id` + `user_id` must be unique.

#### `/api/agency-subscriptions`

Agency subscription · table `agency_subscription` · Any logged-in user

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | integer | auto | Assigned by the database. Ignored if sent. |
| `agency_id` | integer | yes | id of a `agency` |
| `plan_id` | integer | yes | id of a `subscription_plan` |
| `status` | string (max 20) | no | default `"trial"`; one of: `trial`, `active`, `past_due`, `cancelled`, `expired` |
| `starts_on` | date (`YYYY-MM-DD`) | yes |  |
| `ends_on` | date (`YYYY-MM-DD`) |  |  |
| `auto_renew` | boolean | no | default `false` |
| `created_at` | date-time (ISO 8601) | auto | defaults to now |
| `created_by` | integer | auto | set to the logged-in user |
| `updated_at` | date-time (ISO 8601) | auto | set automatically on update |
| `updated_by` | integer | auto | set to the logged-in user on update |

#### `/api/notifications`

Notification · table `notification` · Any logged-in user

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | integer | auto | Assigned by the database. Ignored if sent. |
| `agency_id` | integer |  | id of a `agency` |
| `user_id` | integer | yes | id of a `user` |
| `title` | string (max 255) | yes |  |
| `body` | string | yes |  |
| `link` | string (max 255) |  |  |
| `read_at` | date-time (ISO 8601) |  |  |
| `created_at` | date-time (ISO 8601) | auto | defaults to now |

### Planning & agency setup

#### `/api/activity-types`

Activity type · table `activity_type` · Any logged-in user

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | integer | auto | Assigned by the database. Ignored if sent. |
| `agency_id` | integer | yes | id of a `agency` |
| `name` | string (max 255) | yes |  |
| `created_at` | date-time (ISO 8601) | auto | defaults to now |
| `created_by` | integer | auto | set to the logged-in user |
| `updated_at` | date-time (ISO 8601) | auto | set automatically on update |
| `updated_by` | integer | auto | set to the logged-in user on update |

#### `/api/partner-agencies`

Partner agency · table `partner_agency` · Any logged-in user

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | integer | auto | Assigned by the database. Ignored if sent. |
| `agency_id` | integer | yes | id of a `agency` |
| `name` | string (max 255) | yes |  |
| `type` | string (max 100) | yes | one of: `government_agency`, `educational_institution`, `private_company`, `ngo_cooperative_association` |
| `is_self` | boolean | no | default `false` |
| `archived` | boolean | no | default `false` |
| `created_at` | date-time (ISO 8601) | auto | defaults to now |
| `created_by` | integer | auto | set to the logged-in user |
| `updated_at` | date-time (ISO 8601) | auto | set automatically on update |
| `updated_by` | integer | auto | set to the logged-in user on update |

The combination `agency_id` + `name` must be unique.

#### `/api/funding-sources`

Funding source · table `funding_source` · Any logged-in user

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | integer | auto | Assigned by the database. Ignored if sent. |
| `agency_id` | integer | yes | id of a `agency` |
| `partner_id` | integer |  | id of a `partner_agency` |
| `name` | string (max 255) | yes |  |
| `archived` | boolean | no | default `false` |
| `created_at` | date-time (ISO 8601) | auto | defaults to now |
| `created_by` | integer | auto | set to the logged-in user |
| `updated_at` | date-time (ISO 8601) | auto | set automatically on update |
| `updated_by` | integer | auto | set to the logged-in user on update |

The combination `agency_id` + `name` must be unique.

#### `/api/budget-categories`

Budget category · table `budget_category` · Any logged-in user

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | integer | auto | Assigned by the database. Ignored if sent. |
| `agency_id` | integer | yes | id of a `agency` |
| `name` | string (max 255) | yes |  |
| `created_at` | date-time (ISO 8601) | auto | defaults to now |
| `created_by` | integer | auto | set to the logged-in user |
| `updated_at` | date-time (ISO 8601) | auto | set automatically on update |
| `updated_by` | integer | auto | set to the logged-in user on update |

#### `/api/document-types`

Document type · table `document_type` · Any logged-in user

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | integer | auto | Assigned by the database. Ignored if sent. |
| `agency_id` | integer | yes | id of a `agency` |
| `name` | string (max 255) | yes |  |
| `required_at_creation` | boolean | no | default `false` |
| `created_at` | date-time (ISO 8601) | auto | defaults to now |
| `created_by` | integer | auto | set to the logged-in user |
| `updated_at` | date-time (ISO 8601) | auto | set automatically on update |
| `updated_by` | integer | auto | set to the logged-in user on update |

#### `/api/annual-budgets`

Annual budget · table `annual_budget` · Any logged-in user

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | integer | auto | Assigned by the database. Ignored if sent. |
| `agency_id` | integer | yes | id of a `agency` |
| `funding_source_id` | integer | yes | id of a `funding_source` |
| `activity_type_id` | integer | yes | id of a `activity_type` |
| `year` | integer | yes |  |
| `amount` | decimal (14,2) | yes |  |
| `created_at` | date-time (ISO 8601) | auto | defaults to now |
| `created_by` | integer | auto | set to the logged-in user |
| `updated_at` | date-time (ISO 8601) | auto | set automatically on update |
| `updated_by` | integer | auto | set to the logged-in user on update |

#### `/api/calendar-entries`

Calendar entry · table `calendar_entry` · Any logged-in user

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | integer | auto | Assigned by the database. Ignored if sent. |
| `agency_id` | integer | yes | id of a `agency` |
| `activity_type_id` | integer | yes | id of a `activity_type` |
| `funding_source_id` | integer |  | id of a `funding_source` |
| `title` | string (max 255) | yes |  |
| `planned_start` | date (`YYYY-MM-DD`) | yes |  |
| `planned_end` | date (`YYYY-MM-DD`) | yes |  |
| `planned_venue` | string (max 255) |  |  |
| `status` | string (max 50) | yes |  |
| `published` | boolean | no | default `false` |
| `created_at` | date-time (ISO 8601) | auto | defaults to now |
| `created_by` | integer | auto | set to the logged-in user |
| `updated_at` | date-time (ISO 8601) | auto | set automatically on update |
| `updated_by` | integer | auto | set to the logged-in user on update |

### Activities & participants

#### `/api/activities`

Activity · table `activity` · Any logged-in user

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | integer | auto | Assigned by the database. Ignored if sent. |
| `agency_id` | integer | yes | id of a `agency` |
| `calendar_entry_id` | integer |  | id of a `calendar_entry`; unique |
| `activity_type_id` | integer | yes | id of a `activity_type` |
| `funding_source_id` | integer |  | id of a `funding_source` |
| `title` | string (max 255) | yes |  |
| `venue` | string (max 255) | yes |  |
| `start_date` | date (`YYYY-MM-DD`) | yes |  |
| `end_date` | date (`YYYY-MM-DD`) | yes |  |
| `topic` | string (max 255) |  |  |
| `description` | string |  |  |
| `audience` | string (max 255) |  |  |
| `details` | JSON |  | lead, partner summary, documentation, topics, program flow, `datesTbd` |
| `max_participants` | integer |  |  |
| `is_public` | boolean | no | default `false` |
| `status` | string (max 50) | no | default `"draft"`; one of: `draft`, `upcoming`, `ongoing`, `completed`, `cancelled` |
| `join_code` | string (max 32) | yes | unique |
| `created_at` | date-time (ISO 8601) | auto | defaults to now |
| `created_by` | integer | auto | set to the logged-in user |
| `updated_at` | date-time (ISO 8601) | auto | set automatically on update |
| `updated_by` | integer | auto | set to the logged-in user on update |

#### `/api/activity-objectives`

Activity objective · table `activity_objective` · Any logged-in user

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | integer | auto | Assigned by the database. Ignored if sent. |
| `agency_id` | integer | yes | id of a `agency` |
| `activity_id` | integer | yes | id of a `activity` |
| `text` | string (max 500) | yes |  |
| `sort_order` | integer | no | default `0` |
| `created_at` | date-time (ISO 8601) | auto | defaults to now |
| `created_by` | integer | auto | set to the logged-in user |
| `updated_at` | date-time (ISO 8601) | auto | set automatically on update |
| `updated_by` | integer | auto | set to the logged-in user on update |

#### `/api/activity-outcomes`

Activity outcome · table `activity_outcome` · Any logged-in user

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | integer | auto | Assigned by the database. Ignored if sent. |
| `agency_id` | integer | yes | id of a `agency` |
| `activity_id` | integer | yes | id of a `activity` |
| `text` | string (max 500) | yes |  |
| `sort_order` | integer | no | default `0` |
| `created_at` | date-time (ISO 8601) | auto | defaults to now |
| `created_by` | integer | auto | set to the logged-in user |
| `updated_at` | date-time (ISO 8601) | auto | set automatically on update |
| `updated_by` | integer | auto | set to the logged-in user on update |

#### `/api/activity-partners`

Activity partner · table `activity_partner` · Any logged-in user

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | integer | auto | Assigned by the database. Ignored if sent. |
| `agency_id` | integer | yes | id of a `agency` |
| `activity_id` | integer | yes | id of a `activity` |
| `partner_id` | integer | yes | id of a `partner_agency` |
| `role` | string (max 50) | yes | one of: `implementing`, `funding`, `collaborating`, `participating` |
| `notes` | string |  |  |
| `created_at` | date-time (ISO 8601) | auto | defaults to now |
| `created_by` | integer | auto | set to the logged-in user |
| `updated_at` | date-time (ISO 8601) | auto | set automatically on update |
| `updated_by` | integer | auto | set to the logged-in user on update |

The combination `activity_id` + `partner_id` must be unique.

#### `/api/staffing`

Staffing · table `staffing` · Any logged-in user

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | integer | auto | Assigned by the database. Ignored if sent. |
| `agency_id` | integer | yes | id of a `agency` |
| `activity_id` | integer | yes | id of a `activity` |
| `user_id` | integer | yes | id of a `user` |
| `role_id` | integer | yes | id of a `agency_role` |
| `duty_date` | date (`YYYY-MM-DD`) |  |  |
| `duty` | string (max 255) |  |  |
| `status` | string (max 50) | yes |  |
| `created_at` | date-time (ISO 8601) | auto | defaults to now |
| `created_by` | integer | auto | set to the logged-in user |
| `updated_at` | date-time (ISO 8601) | auto | set automatically on update |
| `updated_by` | integer | auto | set to the logged-in user on update |

#### `/api/registrations`

Registration · table `registration` · Any logged-in user

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | integer | auto | Assigned by the database. Ignored if sent. |
| `agency_id` | integer | yes | id of a `agency` |
| `activity_id` | integer | yes | id of a `activity` |
| `user_id` | integer | yes | id of a `user` |
| `status` | string (max 50) | yes |  |
| `registered_at` | date-time (ISO 8601) | yes |  |

The combination `activity_id` + `user_id` must be unique.

#### `/api/certificate-rules`

Certificate rule · table `certificate_rule` · Any logged-in user

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | integer | auto | Assigned by the database. Ignored if sent. |
| `agency_id` | integer | yes | id of a `agency` |
| `activity_id` | integer | yes | id of a `activity`; unique |
| `min_attendance_pct` | decimal (5,2) | yes |  |
| `require_feedback` | boolean | no | default `false` |
| `require_reentry_plan` | boolean | no | default `false` |
| `require_output` | boolean | no | default `false` |
| `created_at` | date-time (ISO 8601) | auto | defaults to now |
| `created_by` | integer | auto | set to the logged-in user |
| `updated_at` | date-time (ISO 8601) | auto | set automatically on update |
| `updated_by` | integer | auto | set to the logged-in user on update |

#### `/api/certificates`

Certificate · table `certificate` · Any logged-in user

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | integer | auto | Assigned by the database. Ignored if sent. |
| `agency_id` | integer | yes | id of a `agency` |
| `activity_id` | integer | yes | id of a `activity` |
| `user_id` | integer | yes | id of a `user` |
| `certificate_no` | string (max 64) | yes | unique |
| `file_ref` | string (max 500) |  |  |
| `status` | string (max 20) | no | default `"eligible"`; one of: `eligible`, `released`, `revoked` |
| `released_at` | date-time (ISO 8601) |  |  |

### Sessions, attendance & feedback

#### `/api/sessions`

Session · table `session` · Any logged-in user

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | integer | auto | Assigned by the database. Ignored if sent. |
| `agency_id` | integer | yes | id of a `agency` |
| `activity_id` | integer | yes | id of a `activity` |
| `resource_person_id` | integer |  | id of a `user` |
| `title` | string (max 255) | yes |  |
| `session_type` | string (max 20) | yes | one of: `session`, `workshop`, `practicum`, `closing` |
| `session_date` | date (`YYYY-MM-DD`) | yes |  |
| `period` | string (max 10) | yes | one of: `AM`, `PM` |
| `start_time` | time (`HH:MM`) | yes |  |
| `end_time` | time (`HH:MM`) | yes |  |
| `room` | string (max 255) |  |  |
| `description` | string |  |  |
| `qr_token` | string (max 128) | yes | unique |
| `short_code` | string (max 16) | yes |  |
| `opens_at` | date-time (ISO 8601) | yes |  |
| `closes_at` | date-time (ISO 8601) | yes |  |
| `feedback_opens_at` | date-time (ISO 8601) |  |  |
| `created_at` | date-time (ISO 8601) | auto | defaults to now |
| `created_by` | integer | auto | set to the logged-in user |
| `updated_at` | date-time (ISO 8601) | auto | set automatically on update |
| `updated_by` | integer | auto | set to the logged-in user on update |

A day can have several sessions in the same AM or PM period, each with its own venue.

#### `/api/attendance`

Attendance · table `attendance` · Any logged-in user

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | integer | auto | Assigned by the database. Ignored if sent. |
| `agency_id` | integer | yes | id of a `agency` |
| `session_id` | integer | yes | id of a `session` |
| `user_id` | integer | yes | id of a `user` |
| `recorded_by` | integer |  | id of a `user` |
| `client_id` | string (max 64) | yes | unique |
| `direction` | string (max 8) | yes | one of: `in`, `out` |
| `method` | string (max 30) | yes | one of: `qr`, `code`, `manual` |
| `device_created_at` | date-time (ISO 8601) | yes |  |
| `server_received_at` | date-time (ISO 8601) | yes |  |
| `sync_status` | string (max 30) | yes |  |

#### `/api/materials`

Material · table `material` · Any logged-in user

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | integer | auto | Assigned by the database. Ignored if sent. |
| `agency_id` | integer | yes | id of a `agency` |
| `activity_id` | integer | yes | id of a `activity` |
| `session_id` | integer |  | id of a `session` |
| `uploaded_by` | integer | yes | id of a `user` |
| `title` | string (max 255) | yes |  |
| `kind` | string (max 20) | yes | one of: `ppt`, `pdf`, `word`, `image`, `handout`, `link` |
| `file_ref` | string (max 500) |  |  |
| `url` | string (max 500) |  |  |
| `size_bytes` | integer |  |  |
| `uploaded_at` | date-time (ISO 8601) | yes |  |

#### `/api/documents`

Document · table `document` · Any logged-in user

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | integer | auto | Assigned by the database. Ignored if sent. |
| `agency_id` | integer | yes | id of a `agency` |
| `activity_id` | integer | yes | id of a `activity` |
| `session_id` | integer |  | id of a `session` |
| `doc_type_id` | integer | yes | id of a `document_type` |
| `uploaded_by` | integer | yes | id of a `user` |
| `file_name` | string (max 255) | yes |  |
| `file_ref` | string (max 500) | yes |  |
| `size_bytes` | integer | yes |  |
| `attendance_date` | date (`YYYY-MM-DD`) |  | paper attendance sheet: the day it covers |
| `period` | string (max 10) |  | one of: `AM`, `PM`; empty = whole day (or use `session_id`) |
| `note` | string (max 255) |  |  |
| `uploaded_at` | date-time (ISO 8601) | yes |  |

#### `/api/feedback-questions`

Feedback question · table `feedback_question` · Any logged-in user

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | integer | auto | Assigned by the database. Ignored if sent. |
| `agency_id` | integer | yes | id of a `agency` |
| `activity_id` | integer | yes | id of a `activity` |
| `text` | string (max 500) | yes |  |
| `form_date` | date (`YYYY-MM-DD`) |  | the day of the form; it is sent after each session that day |
| `qtype` | string (max 20) | yes | one of: `rating`, `stars`, `emoji`, `agree`, `scale10`, `thumbs`, `choice`, `text` |
| `criterion` | string (max 20) |  | one of: `overall`, `content`, `speaker`, `venue`, `recommend` |
| `options` | JSON |  | the choices, or the quick tags of a `thumbs` question |
| `required` | boolean | no | default `false` |
| `sort_order` | integer | no | default `0` |
| `created_at` | date-time (ISO 8601) | auto | defaults to now |
| `created_by` | integer | auto | set to the logged-in user |
| `updated_at` | date-time (ISO 8601) | auto | set automatically on update |
| `updated_by` | integer | auto | set to the logged-in user on update |

#### `/api/feedback`

Feedback · table `feedback` · Any logged-in user

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | integer | auto | Assigned by the database. Ignored if sent. |
| `agency_id` | integer | yes | id of a `agency` |
| `session_id` | integer | yes | id of a `session` |
| `user_id` | integer | yes | id of a `user` |
| `client_id` | string (max 64) | yes | unique |
| `rating` | integer | yes |  |
| `comments` | string |  |  |
| `is_anonymous` | boolean | no | default `false` |
| `submitted_at` | date-time (ISO 8601) | yes |  |

The combination `session_id` + `user_id` must be unique.

#### `/api/feedback-answers`

Feedback answer · table `feedback_answer` · Any logged-in user

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | integer | auto | Assigned by the database. Ignored if sent. |
| `agency_id` | integer | yes | id of a `agency` |
| `feedback_id` | integer | yes | id of a `feedback`; deleted together with its parent |
| `question_id` | integer | yes | id of a `feedback_question` |
| `rating_value` | integer |  | 1 to 5, 0 to 10 (`scale10`), or 1 / 0 for thumbs up / down |
| `text_value` | string |  | written answer or chosen option |
| `tags` | JSON |  | list of quick tags picked on a `thumbs` question |

The combination `feedback_id` + `question_id` must be unique.

#### `/api/session-feedback-summaries`

Session feedback summary · table `session_feedback_summary` · Any logged-in user

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | integer | auto | Assigned by the database. Ignored if sent. |
| `agency_id` | integer | yes | id of a `agency` |
| `session_id` | integer | yes | id of a `session`; unique |
| `activity_id` | integer | yes | id of a `activity` |
| `resource_person_id` | integer |  | id of a `user` |
| `eligible_count` | integer | no | default `0` |
| `response_count` | integer | no | default `0` |
| `avg_rating` | decimal (3,2) |  |  |
| `rating_5` | integer | yes |  |
| `rating_4` | integer | yes |  |
| `rating_3` | integer | yes |  |
| `rating_2` | integer | yes |  |
| `rating_1` | integer | yes |  |
| `avg_content` | decimal (3,2) |  |  |
| `avg_speaker` | decimal (3,2) |  |  |
| `avg_venue` | decimal (3,2) |  |  |
| `recommend_yes` | integer | no | default `0` |
| `comment_count` | integer | no | default `0` |
| `refreshed_at` | date-time (ISO 8601) | yes |  |

#### `/api/activity-feedback-summaries`

Activity feedback summary · table `activity_feedback_summary` · Any logged-in user

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | integer | auto | Assigned by the database. Ignored if sent. |
| `agency_id` | integer | yes | id of a `agency` |
| `activity_id` | integer | yes | id of a `activity`; unique |
| `sessions_rated` | integer | no | default `0` |
| `eligible_count` | integer | no | default `0` |
| `response_count` | integer | no | default `0` |
| `avg_rating` | decimal (3,2) |  |  |
| `recommend_pct` | decimal (5,2) |  |  |
| `best_session_id` | integer |  | id of a `session` |
| `lowest_session_id` | integer |  | id of a `session` |
| `refreshed_at` | date-time (ISO 8601) | yes |  |

### Budget & resources

#### `/api/budget-items`

Budget item · table `budget_item` · Any logged-in user

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | integer | auto | Assigned by the database. Ignored if sent. |
| `agency_id` | integer | yes | id of a `agency` |
| `activity_id` | integer | yes | id of a `activity` |
| `category_id` | integer | yes | id of a `budget_category` |
| `funding_source_id` | integer |  | id of a `funding_source` |
| `description` | string | yes |  |
| `qty` | decimal (12,2) | yes |  |
| `unit_cost` | decimal (14,2) | yes |  |
| `created_at` | date-time (ISO 8601) | auto | defaults to now |
| `created_by` | integer | auto | set to the logged-in user |
| `updated_at` | date-time (ISO 8601) | auto | set automatically on update |
| `updated_by` | integer | auto | set to the logged-in user on update |

#### `/api/actual-costs`

Actual cost · table `actual_cost` · Any logged-in user

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | integer | auto | Assigned by the database. Ignored if sent. |
| `agency_id` | integer | yes | id of a `agency` |
| `budget_item_id` | integer | yes | id of a `budget_item` |
| `receipt_document_id` | integer |  | id of a `document` |
| `recorded_by` | integer | yes | id of a `user` |
| `amount` | decimal (14,2) | yes |  |
| `incurred_on` | date (`YYYY-MM-DD`) | yes |  |

#### `/api/resources`

Resource · table `resource` · Any logged-in user

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | integer | auto | Assigned by the database. Ignored if sent. |
| `agency_id` | integer | yes | id of a `agency` |
| `activity_id` | integer | yes | id of a `activity` |
| `budget_item_id` | integer |  | id of a `budget_item` |
| `resource_type` | string (max 50) | yes | one of: `people`, `venue`, `tools`, `inputs` |
| `name` | string (max 255) | yes |  |
| `unit` | string (max 50) | yes |  |
| `qty_needed` | decimal (12,2) | yes |  |
| `qty_allocated` | decimal (12,2) | yes |  |
| `status` | string (max 30) | yes |  |
| `created_at` | date-time (ISO 8601) | auto | defaults to now |
| `created_by` | integer | auto | set to the logged-in user |
| `updated_at` | date-time (ISO 8601) | auto | set automatically on update |
| `updated_by` | integer | auto | set to the logged-in user on update |

### Outputs & reports

#### `/api/reentry-plans`

Reentry plan · table `reentry_plan` · Any logged-in user

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | integer | auto | Assigned by the database. Ignored if sent. |
| `agency_id` | integer | yes | id of a `agency` |
| `activity_id` | integer | yes | id of a `activity` |
| `user_id` | integer | yes | id of a `user` |
| `client_id` | string (max 64) | yes | unique |
| `summary` | string (max 255) | yes |  |
| `timeline` | string (max 255) |  |  |
| `details` | string | yes |  |
| `expected_result` | string |  |  |
| `support_needed` | string |  |  |
| `file_ref` | string (max 500) |  |  |
| `status` | string (max 20) | no | default `"pending"`; one of: `pending`, `submitted` |
| `submitted_at` | date-time (ISO 8601) |  |  |

The combination `activity_id` + `user_id` must be unique.

#### `/api/output-submissions`

Output submission · table `output_submission` · Any logged-in user

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | integer | auto | Assigned by the database. Ignored if sent. |
| `agency_id` | integer | yes | id of a `agency` |
| `activity_id` | integer | yes | id of a `activity` |
| `session_id` | integer |  | id of a `session` |
| `user_id` | integer | yes | id of a `user` |
| `client_id` | string (max 64) | yes | unique |
| `title` | string (max 255) | yes |  |
| `kind` | string (max 20) | yes | one of: `photo`, `file`, `video` |
| `file_ref` | string (max 500) | yes |  |
| `size_bytes` | integer | yes |  |
| `submitted_at` | date-time (ISO 8601) | yes |  |

#### `/api/activity-reports`

Activity report · table `activity_report` · Any logged-in user

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | integer | auto | Assigned by the database. Ignored if sent. |
| `agency_id` | integer | yes | id of a `agency` |
| `activity_id` | integer | yes | id of a `activity` |
| `version` | integer | yes |  |
| `status` | string (max 20) | no | default `"generated"`; one of: `generated`, `reviewed`, `final` |
| `title` | string (max 255) | yes |  |
| `input_snapshot` | JSON | yes |  |
| `model` | string (max 64) |  |  |
| `generated_at` | date-time (ISO 8601) |  |  |
| `reviewed_by` | integer |  | id of a `user` |
| `reviewed_at` | date-time (ISO 8601) |  |  |
| `finalized_by` | integer |  | id of a `user` |
| `finalized_at` | date-time (ISO 8601) |  |  |
| `created_at` | date-time (ISO 8601) | auto | defaults to now |
| `created_by` | integer | auto | set to the logged-in user |
| `updated_at` | date-time (ISO 8601) | auto | set automatically on update |
| `updated_by` | integer | auto | set to the logged-in user on update |

The combination `activity_id` + `version` must be unique.

#### `/api/activity-report-sections`

Activity report section · table `activity_report_section` · Any logged-in user

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | integer | auto | Assigned by the database. Ignored if sent. |
| `agency_id` | integer | yes | id of a `agency` |
| `report_id` | integer | yes | id of a `activity_report`; deleted together with its parent |
| `section_key` | string (max 32) | yes | one of: `summary`, `objectives`, `delivery`, `feedback`, `budget`, `outputs`, `recommendations` |
| `title` | string (max 255) | yes |  |
| `body` | string | yes |  |
| `is_edited` | boolean | no | default `false` |
| `sort_order` | integer | no | default `0` |
| `created_at` | date-time (ISO 8601) | auto | defaults to now |
| `created_by` | integer | auto | set to the logged-in user |
| `updated_at` | date-time (ISO 8601) | auto | set automatically on update |
| `updated_by` | integer | auto | set to the logged-in user on update |

The combination `report_id` + `section_key` must be unique.

### Messaging

#### `/api/message-groups`

Message group · table `message_group` · Any logged-in user

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | integer | auto | Assigned by the database. Ignored if sent. |
| `agency_id` | integer | yes | id of a `agency` |
| `activity_id` | integer |  | id of a `activity` |
| `name` | string (max 255) | yes |  |
| `scope` | string (max 20) | yes | one of: `dm`, `activity`, `agency` |
| `archived` | boolean | no | default `false` |
| `created_at` | date-time (ISO 8601) | auto | defaults to now |
| `created_by` | integer | auto | set to the logged-in user |
| `updated_at` | date-time (ISO 8601) | auto | set automatically on update |
| `updated_by` | integer | auto | set to the logged-in user on update |

#### `/api/group-members`

Group member · table `group_member` · Any logged-in user

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | integer | auto | Assigned by the database. Ignored if sent. |
| `agency_id` | integer | yes | id of a `agency` |
| `group_id` | integer | yes | id of a `message_group`; deleted together with its parent |
| `user_id` | integer | yes | id of a `user` |
| `muted` | boolean | no | default `false` |
| `last_read_at` | date-time (ISO 8601) |  |  |
| `joined_at` | date-time (ISO 8601) | yes |  |

The combination `group_id` + `user_id` must be unique.

#### `/api/messages`

Message · table `message` · Any logged-in user

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | integer | auto | Assigned by the database. Ignored if sent. |
| `agency_id` | integer | yes | id of a `agency` |
| `group_id` | integer | yes | id of a `message_group` |
| `sender_id` | integer | yes | id of a `user` |
| `removed_by` | integer |  | id of a `user` |
| `body` | string | yes |  |
| `sent_at` | date-time (ISO 8601) | yes |  |
| `removed` | boolean | no | default `false` |

## Mobile app (participant) API

Everything the UniFyle participant app (`Unifyle_App`) shows and does. Code: `components/router/mobileRouter.js` and `components/controller/mobileController.js`. Every route except `POST /register` needs `Authorization: Bearer <token>` from `POST /api/users/login` with `"client": "mobile"`. Files (photos, documents, videos) travel in the JSON body as `{ "name": "photo.jpg", "data": "data:image/jpeg;base64,..." }`; this router accepts bodies up to 32 MB (files up to 10 MB, videos up to 20 MB, profile photos up to 5 MB). Errors use the usual shape; `details` carries extra data where noted.

**Finding the server during development.** The app looks for the API by itself: on the computer running Metro (the host in Expo's `hostUri`), on `10.0.2.2` (the Android emulator's name for your computer) and on `localhost`, trying ports 8000, 5000, 3000, 8080 and 4000 until `GET /api/health` answers `{ "status": "OK" }`. Set `EXPO_PUBLIC_API_URL` in the app's `.env` to use a fixed address instead (needed for real builds), or `EXPO_PUBLIC_API_PORT` to try other ports.

| Method | Path | What it does |
|---|---|---|
| `POST` | `/api/mobile/register` | Creates a participant account and signs in (same answer as login). Body: `firstName`, `middleName`, `lastName`, `email`, `password` (8+), `contact`, `sex`, `birthDate` (YYYY-MM-DD), `province`, `municipality`. Someone the agency invited by email has a placeholder account; registering claims it. |
| `GET` | `/api/mobile/state` | The participant and their organizations: `user`, `profile`, `agencies` (active memberships), `pendingAgencies`, `invitations`, `revoked`, `notifications`. |
| `PUT` | `/api/mobile/profile` | Name, contact, sex, birth date, province, municipality. Answers the state. |
| `GET` / `PUT` | `/api/mobile/avatar` | The profile photo / set it (`{ file }`) or remove it (`{ remove: true }`). |
| `PUT` | `/api/mobile/notifications/read` | `{ ids }` marks those read; no body marks all read. |
| `POST` | `/api/mobile/join` | Redeems an invitation code `{ code, category? }`. When the code has no category, answers `400` with `details: { needsCategory: true, categories: [...] }`. |
| `POST` | `/api/mobile/invitations/:agencyId/accept` or `/decline` | Answers an invitation from an agency. The invitation notification is then reworded ("You joined …" / "… declined") and marked read. Only the sample data creates invitation notifications; the console does not yet send one when staff invite someone. |
| `GET` / `DELETE` | `/api/mobile/agencies/:agencyId` | The organization page (profile, contact, stats, activities the participant can see) / leave the organization. |
| `POST` / `DELETE` | `/api/mobile/agencies/:agencyId/follow` | Subscribe / unsubscribe. |
| `POST` | `/api/mobile/activities/register` | Registers with an activity code `{ code, activityId? }`. Refuses full, ended and other agencies' activities. |
| `GET` | `/api/mobile/activities/:id` | One activity: overview, days and sessions, materials, updates and, when registered, the participant's attendance, feedback forms, reentry plan, outputs and certificate. |
| `GET` | `/api/mobile/submissions?agencyId=` | Feedback, reentry, outputs and certificate per registered activity (one agency, or all without `agencyId`). |
| `POST` | `/api/mobile/attendance` | Check-in: `{ qr: "<token>-in" }` (the console's session QR) or `{ code, direction? }` (the session's short code), plus `clientId` and `deviceCreatedAt`. A check-in scanned offline is accepted later if it was scanned while the window was open and is sent within `OFFLINE_CHECKIN_HOURS` (default 72) of the scan; older ones are refused with a message asking the participant to have the organizer record the attendance. Sending the same `clientId` twice is safe. |
| `POST` | `/api/mobile/feedback` | `{ sessionId, answers: { [questionId]: value }, anonymous, clientId }`. Only after the session ends and only for a session the participant completed: checked in, then checked out of it (or of a later session in the same morning or afternoon). An incomplete session is not counted in the certificate’s feedback requirement, but a participant with no completed session does not meet it. |
| `PUT` | `/api/mobile/reentry/:activityId` | Submits the reentry plan `{ values: { summary, timeline, details, expected, support }, document? }`. Drafts stay on the phone. |
| `POST` / `DELETE` | `/api/mobile/outputs`, `/api/mobile/outputs/:id` | Adds an output `{ activityId, title, kind: "Photo" or "File" or "Video", sessionId?, file, clientId }` / removes one (not after the certificate is released). |
| `GET` | `/api/mobile/files/:kind/:id` | A file of the participant's: `material`, `output`, `reentry`, `certificate`. |
| `GET` | `/api/mobile/agencies/:agencyId/messaging` | The participant's chats in that organization (agency-wide group, activity groups, direct messages). |
| `GET` / `POST` | `/api/mobile/agencies/:agencyId/messaging/:gid`, `.../:gid/messages` | Open a chat (marks it read) / send `{ text }`. |
| `POST` | `/api/mobile/agencies/:agencyId/messaging/contact` | Starts (or reopens) a direct conversation with the organization's Agency Administrator. |

Certificates follow the console's rules (attendance, feedback, reentry plan and output, as set per activity) and the activity must be over. With automatic release on, an eligible participant gets the certificate the next time the app loads that activity.

## Known limitations

These are current gaps in the API, not bugs in your client:

- **No filtering or paging on lists.** `GET` on a resource returns every row in the table. Filter on the client for now.
- **No per-agency access control on the standard resource endpoints.** Any logged-in user can read and change records of every agency through `/api/activities`, `/api/budget-items` and the rest. The web console uses the agency-scoped `/api/agency`, `/api/workspace` and `/api/platform` instead, which do check membership and role. Limit or remove the standard endpoints before real use.
- **No email.** Approvals, rejections, "needs info", invitations and password resets do not send email; the temporary password is shown once to whoever made the change. Email templates in the platform settings are stored but unused.
- **Platform security settings are stored, not enforced.** Password length rules, 2FA, sign-in lockout and session length from Global settings are not applied. There is no rate limiting on login or on `/api/public`.
- **No password reset by email.** The console's "Forgot password" dialog sends nothing; a Super Admin can reset a password instead.
- **Files are stored on the server's disk** in `server/uploads/`, not in cloud storage.
- **Updating a user's name or contact** is only possible for participants, through `PUT /api/mobile/profile`.
- **The participant app polls** for new chat messages every few seconds while a chat is open; there are no push notifications yet.
