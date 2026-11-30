# Data model v3 → v4

**54 entities** (53 from v3, plus `user_session`). Every table and column is kept; none are merged or collapsed.

## Files

| File | What it is |
|---|---|
| `a4/TMIS_Data_Model_v4_A4.pdf` | 12 A4 pages: a cluster overview, then one cluster per page. Ready to print |
| `a4/TMIS_Data_Model_v4_A4.docx` | The same 12 pages as a Word document |
| `a4/png/` | The same 12 figures as 300 dpi images, for inserting into a document |
| `a4/svg/` | The same 12 figures as SVG |
| `TMIS_Logical_Data_Model_v4.svg` / `.png` | The whole model on one large sheet, coloured by cluster |

Regenerate after editing the tables in `build_data_model.py`:

```
python build_data_model.py      # the one-sheet diagram (takes a few minutes)
python build_a4_clusters.py     # the A4 figures, PDF and PNGs (needs Edge or Chrome, pymupdf and python-docx)
```

The figures are 159 mm wide, the text width of A4 with 1 inch margins. Insert them at that width. With a wider
binding margin they shrink to fit, and the text gets slightly smaller.

## Entity clusters

| Cluster | Tables |
|---|---|
| A · Agencies and People (6) | agency, agency_follower, user_session, user, participant_profile, notification |
| B · Membership, Roles and Menus (4) | agency_membership, membership_menu, agency_role, role_menu |
| C · Invitations and Subscriptions (5) | participant_category, invitation, invitation_redemption, subscription_plan, agency_subscription |
| D · Platform Administration (5) | agency_application, application_document, platform_setting, audit_log, platform_default_item |
| E · Planning and Lookups (7) | activity_type, annual_budget, calendar_entry, budget_category, partner_agency, funding_source, document_type |
| F · Activities and Participation (6) | activity, activity_objective, activity_outcome, activity_partner, staffing, registration |
| G · Sessions, Attendance and Files (4) | session, attendance, material, document |
| H · Feedback (5) | feedback_question, feedback_answer, feedback, session_feedback_summary, activity_feedback_summary |
| I · Budget and Resources (3) | budget_item, actual_cost, resource |
| J · Outputs, Reports and Certificates (6) | activity_report, activity_report_section, output_submission, reentry_plan, certificate, certificate_rule |
| K · Messaging (3) | message_group, group_member, message |

## Changes to match the server

| Change | Detail |
|---|---|
| Database | PostgreSQL (Supabase), no longer MySQL |
| Types | Ids and foreign keys are `integer` (auto-increment), not `char(36)`; `boolean`, `timestamptz` and `jsonb` replace the MySQL types |
| `user` | `password_hash` is named `password` (it still holds the hash) |

## Changes from the web console revisions

These are in `server/components/models`. A new database gets them automatically; a database created earlier is
brought up to date by `server/components/utils/migrations.js`, which runs on every server start and with
`npm run db:schema`.

| Table | Change | Why |
|---|---|---|
| `session` | Unique (activity_id, session_date, period) **removed** | Several sessions in one AM or PM, each with its own venue |
| `document` | + `attendance_date`, `period`, `note` | Attached paper attendance sheets |
| `feedback_question` | + `form_date`; `qtype` is now rating, stars, emoji, agree, scale10, thumbs, choice or text (server: rating, choice, text) | One feedback form per day and the new rating types |
| `feedback_answer` | + `tags` | Quick tags on thumbs questions |
| `session_feedback_summary` | `recommend_yes` counts 9 and 10 answers | Recommend is now a 0–10 question |

## Changes from the frontend-backend integration

| Table | Change | Why |
|---|---|---|
| New `user_session` | One row per sign-in (web or mobile) with expiry and sign-out | Signing out revokes only that session |
| `agency` | + `description`, `brand` | Settings → Branding |
| `activity` | + `details` | Lead, partner summary, documentation, program flow |
| `application_document` | + `doc_label`; `doc_kind` adds `entity_proof` | Proof-of-entity documents at registration |
| `participant_category` | + `archived` | Categories can be archived |

## Out of date

`TMIS_Logical_Data_Model_v3.docx`, `build_data_model_doc.py` and `build_schema_sql.py` still describe the MySQL
version.
