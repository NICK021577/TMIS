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
    Invitation, Notification,
} = require('../models');
const { applyMigrations } = require('../utils/migrations');
const { findOrCreate, provisionAgency } = require('../utils/provision');
const { DOC_SLOT } = require('../utils/labels');
const D = require('./seedData');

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

main()
    .catch((error) => {
        console.error('Seed failed:', error.message);
        process.exitCode = 1;
    })
    .finally(() => sql.end());
