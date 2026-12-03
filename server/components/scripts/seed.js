const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });

const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { sql } = require('../config/dbConnect');
const { SALT } = require('../config/config');
const {
    User, Agency, AgencyRole, AgencyMembership, AgencyApplication, ApplicationDocument, AuditLog,
    ParticipantProfile, ParticipantCategory, PartnerAgency, FundingSource, ActivityType, BudgetCategory, AnnualBudget,
    CalendarEntry, Activity, ActivityObjective, ActivityOutcome, ActivityPartner, Registration, BudgetItem, ActualCost,
    Invitation, Notification, Session, Staffing, Resource, Document, DocumentType, Attendance, Feedback, FeedbackQuestion,
    FeedbackAnswer, ReentryPlan, OutputSubmission, MessageGroup, GroupMember, Message,
} = require('../models');
const { applyMigrations } = require('../utils/migrations');
const { findOrCreate, provisionAgency } = require('../utils/provision');
const { DOC_SLOT } = require('../utils/labels');
const D = require('./seedData');
const { seedMobile } = require('./seedMobile');

/**
 * Starter data so the console can be signed in to and every page has something to show. Safe to run again:
 * anything that already exists (found by email, short name, title…) is left as it is.
 *   npm run db:seed
 *
 * The data is in seedData.js (ported from the web console's former dummy data).
 * Development accounts only. Change these passwords, or delete the accounts, before real use.
 */

const hash = (pw) => bcrypt.hash(pw, SALT);
const at = (isoDate) => new Date(`${isoDate}T08:00:00+08:00`);

async function createUser(account, { superAdmin = false, password, status = 'active' } = {}) {
    const existing = await User.findByEmail(account.email);
    if (existing) return existing;
    const user = await User.create({
        email: account.email,
        password: await hash(password ?? account.password),
        first_name: account.first,
        last_name: account.last,
        status,
        is_super_admin: superAdmin,
        must_reset_password: false,
        ...(account.joined ? { created_at: at(account.joined) } : {}),
    });
    console.log(`Created ${superAdmin ? 'super admin' : 'account'} ${account.email}`);
    return user;
}

async function main() {
    await applyMigrations();

    /* Super admin */
    const superAdmin = await createUser(D.SUPER_ADMIN, { superAdmin: true });
    const by = superAdmin.id;

    /* Agencies, each with its built-in roles, default menus and lookup lists */
    const agencies = {};
    const roles = {};
    for (const { created, ...fields } of D.AGENCIES) {
        const isNew = !(await Agency.exists({ short_name: fields.short_name }));
        const result = await provisionAgency({ ...fields, created_at: at(created) }, by);
        agencies[fields.short_name] = result.agency;
        roles[fields.short_name] = result.roles;
        if (isNew) console.log(`Created agency ${fields.short_name}`);
    }

    /* Agency staff */
    const staff = {};
    for (const person of D.STAFF) {
        const user = await createUser(person, { password: person.password ?? D.DEMO_PASSWORD });
        staff[person.email] = user;
        for (const [shortName, roleName, joined, status = 'active'] of person.memberships) {
            await findOrCreate(AgencyMembership, { agency_id: agencies[shortName].id, user_id: user.id }, {
                role_id: roles[shortName][roleName].id, status, joined_at: at(joined), created_by: by,
            });
        }
    }
    const prri = agencies.PRRI;
    const prriAdmin = staff['alexis.ramos@prri.gov.ph'];
    const base = { agency_id: prri.id, created_by: prriAdmin.id };

    /* Agency applications */
    for (const a of D.APPLICATIONS) {
        if (await AgencyApplication.exists({ acronym: a.acronym })) continue;
        const app = await AgencyApplication.create({
            agency_id: a.status === 'approved' ? agencies[a.acronym]?.id ?? null : null,
            reviewed_by: a.reviewed ? by : null,
            agency_name: a.agency, acronym: a.acronym, agency_type: a.type, region: a.region,
            contact_first_name: a.first, contact_middle_name: a.middle ?? null, contact_last_name: a.last,
            contact_email: a.email, contact_phone: a.phone,
            status: a.status, reason: a.reason ?? null,
            submitted_at: at(a.submitted), reviewed_at: a.reviewed ? at(a.reviewed) : null,
        });
        // Sample documents are listed but have no file on the server
        await ApplicationDocument.insertMany(a.docs.map((d) => ({
            application_id: app.id, doc_kind: DOC_SLOT[d.slot], doc_label: d.kind, file_name: d.file, file_ref: `seed/${d.file}`, size_bytes: d.size,
        })));
        console.log(`Created application ${a.acronym}`);
    }

    /* PRRI partner directory and funding sources */
    const partners = {};
    for (const p of D.PARTNERS) partners[p.name] = await findOrCreate(PartnerAgency, { agency_id: prri.id, name: p.name }, { type: p.type, created_by: prriAdmin.id });
    partners.self = await PartnerAgency.findOne({ agency_id: prri.id, is_self: true });
    const funding = {};
    for (const f of D.FUNDING) {
        funding[f.name] = await findOrCreate(FundingSource, { agency_id: prri.id, name: f.name }, { partner_id: f.partner ? partners[f.partner].id : null, created_by: prriAdmin.id });
    }

    const typeId = async (agencyId, name, actor) => (await findOrCreate(ActivityType, { agency_id: agencyId, name }, { created_by: actor })).id;
    const firstType = await ActivityType.findOne({ agency_id: prri.id });
    await findOrCreate(AnnualBudget, { agency_id: prri.id, year: D.ANNUAL_BUDGET.year }, {
        funding_source_id: funding['GAA 2025'].id, activity_type_id: firstType.id, amount: D.ANNUAL_BUDGET.amount, created_by: prriAdmin.id,
    });

    /* Activities */
    const activities = {};
    for (const a of D.ACTIVITIES) {
        const agency = agencies[a.agency];
        const actor = a.agency === 'PRRI' ? prriAdmin.id : by;
        const extra = D.ACTIVITY_DETAILS[a.key];
        const existing = await Activity.findOne({ agency_id: agency.id, title: a.title, start_date: a.start });
        if (existing) { activities[a.key] = existing; continue; }

        const activity = await Activity.create({
            agency_id: agency.id,
            activity_type_id: await typeId(agency.id, a.type, actor),
            funding_source_id: a.funding ? funding[a.funding].id : null,
            title: a.title, venue: a.venue, start_date: a.start, end_date: a.end,
            max_participants: a.capacity, is_public: !!a.public, status: a.status,
            join_code: `${a.agency}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
            description: extra?.description ?? null,
            audience: extra?.audience ?? null,
            topic: extra?.topics ?? null,
            details: extra ? { lead: extra.lead, agencies: extra.agencies, documentation: extra.documentation, topics: extra.topics, programFlow: extra.programFlow } : {},
            created_at: at(a.start),
            created_by: actor,
        });
        activities[a.key] = activity;
        if (extra) {
            const lines = (list) => list.map((t, i) => ({ agency_id: agency.id, activity_id: activity.id, text: t, sort_order: i, created_by: actor }));
            await ActivityObjective.insertMany(lines(extra.objectives));
            await ActivityOutcome.insertMany(lines(extra.outcomes));
            await ActivityPartner.insertMany(extra.partners.map((p) => ({
                agency_id: agency.id, activity_id: activity.id, partner_id: partners[p.partner].id, role: p.role, notes: p.notes, created_by: actor,
            })));
        }
        console.log(`Created activity ${a.agency}: ${a.title} (${a.start})`);
    }

    /* Budget lines and what was actually spent */
    for (const [key, category, item, qty, unit, source, actual] of D.BUDGET_ITEMS) {
        const activity = activities[key];
        const categoryRow = await findOrCreate(BudgetCategory, { agency_id: prri.id, name: category }, { created_by: prriAdmin.id });
        const line = await findOrCreate(BudgetItem, { activity_id: activity.id, description: item }, {
            ...base, category_id: categoryRow.id, funding_source_id: funding[source].id, qty, unit_cost: unit,
        });
        if (actual !== undefined && !(await ActualCost.exists({ budget_item_id: line.id }))) {
            await ActualCost.create({ agency_id: prri.id, budget_item_id: line.id, recorded_by: prriAdmin.id, amount: actual, incurred_on: activity.end_date });
        }
    }

    /* Calendar plans */
    for (const p of D.PLANS) {
        await findOrCreate(CalendarEntry, { agency_id: prri.id, title: p.title }, {
            created_by: prriAdmin.id, activity_type_id: await typeId(prri.id, p.type, prriAdmin.id), funding_source_id: funding[p.funding].id,
            planned_start: p.start, planned_end: p.end, planned_venue: p.venue, status: 'planned', published: p.published,
        });
    }

    /* Participants (mobile app users), their profiles and registrations */
    const categories = Object.fromEntries((await ParticipantCategory.find({ agency_id: prri.id })).map((c) => [c.name, c.id]));
    for (const p of D.PARTICIPANTS) {
        const user = await createUser(p, { password: D.PARTICIPANT_PASSWORD, status: p.suspendedAccount ? 'suspended' : 'active' });
        await findOrCreate(ParticipantProfile, { user_id: user.id }, { municipality: p.municipality, province: p.province, onboarded_at: at(p.joined) });
        for (const shortName of ['PRRI', p.alsoIn].filter(Boolean)) {
            await findOrCreate(AgencyMembership, { agency_id: agencies[shortName].id, user_id: user.id }, {
                role_id: roles[shortName].Participant.id,
                category_id: shortName === 'PRRI' ? categories[p.category] ?? null : null,
                affiliation: p.affiliation,
                status: p.status ?? 'active',
                joined_at: at(p.joined),
                created_by: user.id,
            });
        }
        for (const key of p.activities) {
            await findOrCreate(Registration, { activity_id: activities[key].id, user_id: user.id }, {
                agency_id: prri.id, status: 'registered', registered_at: at(p.joined),
            });
        }
    }

    /* Invite codes */
    const participantRole = roles.PRRI.Participant;
    for (const i of D.INVITES) {
        await findOrCreate(Invitation, { code: i.code }, {
            agency_id: prri.id, role_id: participantRole.id, category_id: i.category ? categories[i.category] : null,
            expires_at: new Date(`${i.expires}T23:59:59+08:00`), max_uses: i.limit, created_by: prriAdmin.id,
        });
    }

    /* Notifications of the sample Agency Administrator (added once) */
    if (!(await Notification.exists({ user_id: prriAdmin.id }))) {
        await Notification.insertMany(D.NOTIFICATIONS.map((n) => ({
            agency_id: prri.id, user_id: prriAdmin.id, title: n.title, body: n.body,
            link: n.link.replace('{1}', activities[1].id),
            created_at: new Date(Date.now() - n.minutesAgo * 60000),
            read_at: n.read ? new Date() : null,
        })));
    }

    /* Inside activity 1: sessions, staffing, attendance, feedback, plans, outputs, messages (added once) */
    await seedWorkspace({ prri, prriAdmin, activity: activities[D.WORKSPACE.activity] });

    /* The participant app's data: its organizations, activities, and the sample participant (seedMobile.js) */
    await seedMobile({ superAdmin });

    /* Platform audit log (added once) */
    for (const e of D.AUDIT) {
        if (await AuditLog.exists({ action: e.action, target_label: e.target_label })) continue;
        await AuditLog.create({
            agency_id: e.agency ? agencies[e.agency].id : null, action: e.action, target_type: e.target_type, target_label: e.target_label,
            created_at: new Date(e.at), created_by: by,
        });
    }

    console.log('Seed finished.');
}

/** Demo content inside one activity (seedData.js WORKSPACE). Skipped when the activity already has sessions. */
async function seedWorkspace({ prri, prriAdmin, activity }) {
    const W = D.WORKSPACE;
    if (await Session.exists({ activity_id: activity.id })) return;
    const by = prriAdmin.id;
    const base = { agency_id: prri.id, created_by: by };
    const first = activity.start_date instanceof Date ? activity.start_date.toISOString().slice(0, 10) : String(activity.start_date).slice(0, 10);
    const day = (n) => {
        const d = new Date(`${first}T00:00:00Z`);
        d.setUTCDate(d.getUTCDate() + n - 1);
        return d.toISOString().slice(0, 10);
    };
    const when = (n, hm, plusMinutes = 0) => new Date(new Date(`${day(n)}T${hm}:00+08:00`).getTime() + plusMinutes * 60000);
    const userOf = {};
    for (const email of new Set([...W.staffing.map((s) => s[1]), ...D.PARTICIPANTS.map((p) => p.email), 'alexis.ramos@prri.gov.ph'])) {
        userOf[email] = await User.findByEmail(email);
    }
    const registered = D.PARTICIPANTS.filter((p) => p.activities.includes(W.activity)).map((p) => p.email);

    const sessions = [];
    // sessions taught by staff who have an account are linked to it (they see their own feedback)
    const speakerAccount = (speaker) => (/Castor/.test(speaker) ? userOf['l.castor@prri.gov.ph'] : /Lucero/.test(speaker) ? userOf['a.lucero@prri.gov.ph'] : null);
    for (const [n, period, start, end, title, speaker, room] of W.sessions) {
        sessions.push(await Session.create({
            ...base, activity_id: activity.id, title, session_type: 'session', session_date: day(n), period, start_time: start, end_time: end,
            room, speaker, resource_person_id: speakerAccount(speaker)?.id ?? null, qr_token: crypto.randomBytes(24).toString('hex'), short_code: crypto.randomBytes(3).toString('hex').toUpperCase(),
            opens_at: when(n, start, -30), closes_at: when(n, end, 30), feedback_opens_at: when(n, end),
        }));
    }
    const sessionDay = (s) => W.sessions[sessions.indexOf(s)][0];
    const hm = (t) => String(t).slice(0, 5);

    for (const [n, email, role, duty, status] of W.staffing) {
        const user = userOf[email];
        const membership = await AgencyMembership.findOne({ agency_id: prri.id, user_id: user.id });
        await Staffing.create({ ...base, activity_id: activity.id, user_id: user.id, role_id: membership.role_id, duty_date: day(n), activity_role: role, duty, status });
    }
    for (const [type, name, unit, needed, allocated, status] of W.resources) {
        await Resource.create({ ...base, activity_id: activity.id, resource_type: type, name, unit, qty_needed: needed, qty_allocated: allocated, status });
    }
    for (const [file, type, uploaded, kb] of W.documents) {
        const typeRow = await findOrCreate(DocumentType, { agency_id: prri.id, name: type }, { created_by: by, required_at_creation: false });
        await Document.create({ agency_id: prri.id, activity_id: activity.id, doc_type_id: typeRow.id, uploaded_by: by, file_name: file, file_ref: `sample/${file}`, size_bytes: kb * 1024, uploaded_at: at(uploaded) });
    }

    // Attendance: a check-in and a check-out at every session, for everyone who came
    for (const email of registered) {
        for (const s of sessions) {
            const n = sessionDay(s);
            if ((W.absent[email] ?? []).includes(n)) continue;
            const jitter = (email.length * 7 + s.id) % 14;
            for (const [direction, time] of [['in', when(n, hm(s.start_time), -jitter)], ['out', when(n, hm(s.end_time), jitter % 6)]]) {
                await Attendance.create({
                    agency_id: prri.id, session_id: s.id, user_id: userOf[email].id, client_id: crypto.randomUUID(), direction, method: 'qr',
                    device_created_at: time, server_received_at: time, sync_status: 'synced',
                });
            }
        }
    }

    // The standard feedback form on days 1 and 2, and the answers of those who rated the first three sessions
    const questions = {};
    for (const n of W.feedbackDays) {
        questions[n] = [];
        for (const [i, q] of W.questions.entries()) {
            questions[n].push(await FeedbackQuestion.create({
                ...base, activity_id: activity.id, form_date: day(n), sort_order: i, archived: false, options: q.options ?? null,
                criterion: q.criterion ?? null, text: q.text, qtype: q.qtype, required: q.required,
            }));
        }
    }
    await Activity.findByIdAndUpdate(activity.id, { details: { ...(activity.details ?? {}), feedbackForms: W.feedbackDays.map(day) } });
    for (const [k, [email, index, stars, comment]] of W.feedback.entries()) {
        const s = sessions[index];
        const n = sessionDay(s);
        const fb = await Feedback.create({
            agency_id: prri.id, session_id: s.id, user_id: userOf[email].id, client_id: crypto.randomUUID(), rating: stars,
            comments: comment, is_anonymous: true, submitted_at: when(n, hm(s.end_time), 5 + (k % 40)),
        });
        const near = (d) => Math.max(1, Math.min(5, stars + d));
        const agree = [near(0), near(k % 3 === 0 ? -1 : 0)];
        let agreeIndex = 0;
        const answers = [];
        for (const q of questions[n] ?? []) {
            const a = { agency_id: prri.id, feedback_id: fb.id, question_id: q.id };
            if (q.qtype === 'stars') answers.push({ ...a, rating_value: stars });
            else if (q.qtype === 'agree') answers.push({ ...a, rating_value: agree[agreeIndex++] });
            else if (q.qtype === 'rating') answers.push({ ...a, rating_value: near(k % 4 === 0 ? -1 : 0) });
            else if (q.qtype === 'emoji') answers.push({ ...a, rating_value: near(0) });
            else if (q.qtype === 'thumbs') answers.push({ ...a, rating_value: stars >= 4 ? 1 : 0, tags: stars >= 4 ? ['Clear', 'Practical'].slice(0, 1 + (k % 2)) : ['Too fast'] });
            else if (q.qtype === 'scale10') answers.push({ ...a, rating_value: stars >= 5 ? 10 - (k % 2) : stars === 4 ? 8 + (k % 2) : 6 });
            else if (q.qtype === 'text' && comment && q.sort_order === (stars >= 5 ? 7 : 8)) answers.push({ ...a, text_value: comment });
        }
        if (answers.length) await FeedbackAnswer.insertMany(answers);
    }

    for (const p of W.reentry) {
        await ReentryPlan.create({
            agency_id: prri.id, activity_id: activity.id, user_id: userOf[p.email].id, client_id: crypto.randomUUID(), summary: p.summary,
            timeline: p.timeline || null, details: p.details, expected_result: p.result, support_needed: p.support, status: 'submitted', submitted_at: when(3, '15:00'),
            ...(p.file ? { file_ref: `sample/${p.file[0]}`, file_name: p.file[0], size_bytes: p.file[1] * 1024 } : {}),
        });
    }
    for (const [email, title, kind, file, kb, index] of W.outputs) {
        await OutputSubmission.create({
            agency_id: prri.id, activity_id: activity.id, session_id: sessions[index].id, user_id: userOf[email].id, client_id: crypto.randomUUID(),
            title, kind, file_ref: `sample/${file}`, file_name: file, size_bytes: kb * 1024, submitted_at: when(sessionDay(sessions[index]), '16:45'),
        });
    }

    // Messaging: an activity group with a short conversation, and an agency-wide group
    const participantIds = registered.map((e) => userOf[e].id);
    const everyone = (await AgencyMembership.find({ agency_id: prri.id, status: 'active' })).map((m) => m.user_id);
    for (const g of W.groups) {
        const group = await MessageGroup.create({ ...base, activity_id: g.scope === 'activity' ? activity.id : null, name: g.name, scope: g.scope, archived: false, admins_only: false });
        const members = [...new Set([by, ...(g.scope === 'activity' ? [...participantIds, userOf['m.flores@prri.gov.ph'].id] : everyone)])];
        await GroupMember.insertMany(members.map((id) => ({ agency_id: prri.id, group_id: group.id, user_id: id, muted: false, is_admin: id === by, silenced: false, joined_at: when(1, '07:00') })));
        for (const [i, [email, body]] of g.messages.entries()) {
            await Message.create({ agency_id: prri.id, group_id: group.id, sender_id: userOf[email].id, body, sent_at: when(2, '08:42', i * 15), removed: false });
        }
    }
    console.log(`Seeded the workspace of activity: ${activity.title}`);
}

main()
    .catch((error) => {
        console.error('Seed failed:', error.message);
        process.exitCode = 1;
    })
    .finally(() => sql.end());
