const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const User = require('../models/userModel');
const Agency = require('../models/agencyModel');
const AgencyRole = require('../models/agencyRoleModel');
const AgencyMembership = require('../models/agencyMembershipModel');
const ParticipantProfile = require('../models/participantProfileModel');
const ParticipantCategory = require('../models/participantCategoryModel');
const PartnerAgency = require('../models/partnerAgencyModel');
const FundingSource = require('../models/fundingSourceModel');
const ActivityType = require('../models/activityTypeModel');
const BudgetCategory = require('../models/budgetCategoryModel');
const AnnualBudget = require('../models/annualBudgetModel');
const CalendarEntry = require('../models/calendarEntryModel');
const Activity = require('../models/activityModel');
const ActivityObjective = require('../models/activityObjectiveModel');
const ActivityOutcome = require('../models/activityOutcomeModel');
const ActivityPartner = require('../models/activityPartnerModel');
const Registration = require('../models/registrationModel');
const Session = require('../models/sessionModel');
const Attendance = require('../models/attendanceModel');
const BudgetItem = require('../models/budgetItemModel');
const ActualCost = require('../models/actualCostModel');
const Invitation = require('../models/invitationModel');
const InvitationRedemption = require('../models/invitationRedemptionModel');
const Notification = require('../models/notificationModel');
const AuditLog = require('../models/auditLogModel');
const Feedback = require('../models/feedbackModel');
const FeedbackQuestion = require('../models/feedbackQuestionModel');
const FeedbackAnswer = require('../models/feedbackAnswerModel');
const ReentryPlan = require('../models/reentryPlanModel');
const AgencyFollower = require('../models/agencyFollowerModel');
const Certificate = require('../models/certificateModel');
const { joinActivityGroups } = require('../utils/messaging');
const Document = require('../models/documentModel');
const Resource = require('../models/resourceModel');
const DocumentType = require('../models/documentTypeModel');
const { HTTP_STATUS } = require('../config/constants');
const { SALT } = require('../config/config');
const { AppError } = require('../middleware/errorHandler');
const { PARTICIPANT_ROLE } = require('../utils/workspace');
const {
    PARTNER_TYPE, PARTNER_TYPE_LABEL, ACTIVITY_STATUS, ACTIVITY_STATUS_LABEL, PARTNER_ROLE, PARTNER_ROLE_LABEL,
    MEMBERSHIP_STATUS_LABEL, codeOf,
} = require('../utils/labels');
const { isoDate, shortDate, relativeTime, fullName } = require('../utils/format');
const { saveUpload } = require('../utils/files');
const { tempPassword } = require('../utils/provision');

/**
 * The agency workspace of the web console: settings lists, calendar, activities, budget, participants,
 * invite codes and notifications of the signed-in person's agency.
 * Every handler runs after `authentication` + `agencyMember`, so request.agency = { agencyId, userId, roleName, isAdmin, ... }.
 * Reads answer in the shapes the console already uses (client/src/data/mockData.js); every write answers with the fresh state.
 */

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const NO_CATEGORY = 'No preset';

const byKey = (rows, key) => rows.reduce((map, row) => {
    (map[row[key]] ??= []).push(row);
    return map;
}, {});
const sum = (rows, key) => rows.reduce((s, r) => s + Number(r[key] || 0), 0);

function toId(value, message = 'Not found') {
    const id = Number(value);
    if (!Number.isInteger(id) || id <= 0) throw new AppError(message, HTTP_STATUS.NOT_FOUND);
    return id;
}

function text(value, { max = 255, required, label = 'This field' } = {}) {
    const v = String(value ?? '').trim();
    if (required && !v) throw new AppError(`${label} is required.`, HTTP_STATUS.BAD_REQUEST);
    if (v.length > max) throw new AppError(`${label} must be at most ${max} characters.`, HTTP_STATUS.BAD_REQUEST);
    return v;
}

function date(value, label) {
    const v = String(value ?? '');
    if (!DATE_PATTERN.test(v) || Number.isNaN(Date.parse(v))) throw new AppError(`${label} must be a valid date.`, HTTP_STATUS.BAD_REQUEST);
    return v;
}

function audit(ctx, action, targetType, targetLabel, detail) {
    return AuditLog.create({
        agency_id: ctx.agencyId, action, target_type: targetType, target_label: String(targetLabel).slice(0, 255), detail: detail ?? null, created_by: ctx.userId,
    });
}

/** "June 17–19, 2025" (same wording as client/src/lib/budgetModel.js formatRange) */
function dateRange(start, end) {
    const [sy, sm, sd] = isoDate(start).split('-').map(Number);
    const [ey, em, ed] = isoDate(end).split('-').map(Number);
    if (sy === ey && sm === em && sd === ed) return `${MONTHS[sm - 1]} ${sd}, ${sy}`;
    if (sy === ey && sm === em) return `${MONTHS[sm - 1]} ${sd}–${ed}, ${sy}`;
    if (sy === ey) return `${MONTHS[sm - 1]} ${sd} – ${MONTHS[em - 1]} ${ed}, ${sy}`;
    return `${MONTHS[sm - 1]} ${sd}, ${sy} – ${MONTHS[em - 1]} ${ed}, ${ey}`;
}

/** A row of this agency, or 404. */
async function own(Model, ctx, id, what) {
    const row = await Model.findOne({ id: toId(id, `${what} not found`), agency_id: ctx.agencyId });
    if (!row) throw new AppError(`${what} not found`, HTTP_STATUS.NOT_FOUND);
    return row;
}

/** Id of the agency's lookup row with this name. `create` adds it when missing (activity types, budget categories). */
async function idByName(Model, ctx, name, { create = false, what = 'item' } = {}) {
    const clean = String(name ?? '').trim();
    if (!clean) return null;
    const rows = await Model.find({ agency_id: ctx.agencyId });
    const found = rows.find((r) => r.name.toLowerCase() === clean.toLowerCase());
    if (found) return found.id;
    if (!create) throw new AppError(`Unknown ${what}: ${clean}.`, HTTP_STATUS.BAD_REQUEST);
    return (await Model.create({ agency_id: ctx.agencyId, name: clean.slice(0, 255), created_by: ctx.userId })).id;
}

async function participantRole(agencyId) {
    const role = await AgencyRole.findOne({ agency_id: agencyId, name: PARTICIPANT_ROLE });
    if (!role) throw new AppError('This agency has no Participant role.', HTTP_STATUS.CONFLICT);
    return role;
}

/* ── state ────────────────────────────────────────────────────────────── */

async function loadProfile(agency) {
    const values = Array.isArray(agency.values) ? agency.values : [];
    return {
        profile: {
            name: agency.name, shortName: agency.short_name, mission: agency.mission ?? '', vision: agency.vision ?? '',
            values: values.join('; '), mandate: agency.mandate ?? '', description: agency.description ?? '',
            region: agency.region, contact: agency.contact_email ?? '',
            // shown on the public page and on the participant app's Contact tab
            website: agency.contact?.website ?? '', phone: agency.contact?.phone ?? '', address: agency.contact?.address ?? '', officeHours: agency.contact?.hours ?? '',
        },
        brand: agency.brand ?? null,
        logo: agency.logo_url ?? null,
        cover: agency.cover_url ?? null,
    };
}

/**
 * The status an activity shows. Draft and Cancelled are always set by hand. Any other status follows the dates
 * (before the start Upcoming, during Ongoing, after the end Completed), unless someone set it by hand
 * (details.statusMode = 'manual'), for example to close an activity early.
 */
function effectiveStatus(a, today = isoDate(new Date())) {
    const extra = a.details ?? {};
    if (a.status === 'draft' || a.status === 'cancelled' || extra.statusMode === 'manual' || extra.datesTbd) return a.status;
    const start = isoDate(a.start_date);
    const end = isoDate(a.end_date);
    return today < start ? 'upcoming' : today > end ? 'completed' : 'ongoing';
}
const isAutomatic = (a) => !['draft', 'cancelled'].includes(a.status) && a.details?.statusMode !== 'manual';

async function loadActivities(ctx, agency, names) {
    const rows = await Activity.find({ agency_id: ctx.agencyId }, { sort: { start_date: -1, id: -1 } });
    const ids = rows.map((a) => a.id).concat(0);
    const [registrations, objectives, outcomes, partners] = await Promise.all([
        Registration.find({ activity_id: ids }),
        ActivityObjective.find({ activity_id: ids }, { sort: { sort_order: 1, id: 1 } }),
        ActivityOutcome.find({ activity_id: ids }, { sort: { sort_order: 1, id: 1 } }),
        ActivityPartner.find({ activity_id: ids }, { sort: { id: 1 } }),
    ]);
    const regs = byKey(registrations, 'activity_id');
    const objs = byKey(objectives, 'activity_id');
    const outs = byKey(outcomes, 'activity_id');
    const parts = byKey(partners, 'activity_id');

    const activities = [];
    const details = {};
    const activityPartners = {};
    const published = {};
    for (const a of rows) {
        const extra = a.details ?? {};
        const start = isoDate(a.start_date);
        const end = isoDate(a.end_date);
        activities.push({
            id: a.id,
            title: a.title,
            type: names.types[a.activity_type_id] ?? '',
            date: extra.datesTbd ? 'Dates to be set' : dateRange(start, end),
            dateShort: extra.datesTbd ? 'TBD' : `${MONTHS[Number(start.slice(5, 7)) - 1].slice(0, 3).toUpperCase()} ${start.slice(8)}`,
            start: extra.datesTbd ? '' : start,
            end: extra.datesTbd ? '' : end,
            venue: a.venue,
            status: ACTIVITY_STATUS_LABEL[effectiveStatus(a)],
            statusMode: isAutomatic(a) ? 'auto' : 'manual',
            participants: (regs[a.id] ?? []).length,
            capacity: a.max_participants ?? 0,
            tenant: agency.short_name,
        });
        details[a.id] = {
            description: a.description ?? '',
            funding: names.funding[a.funding_source_id] ?? '',
            lead: extra.lead ?? '',
            agencies: extra.agencies ?? '',
            audience: a.audience ?? 'participants',
            topics: extra.topics ?? a.topic ?? '',
            documentation: extra.documentation ?? '',
            objectives: (objs[a.id] ?? []).map((o) => o.text),
            outcomes: (outs[a.id] ?? []).map((o) => o.text),
            programFlow: extra.programFlow ?? null,
        };
        activityPartners[a.id] = (parts[a.id] ?? []).map((p) => ({ id: p.id, partnerId: p.partner_id, role: PARTNER_ROLE_LABEL[p.role], notes: p.notes ?? '' }));
        published[`a${a.id}`] = !!a.is_public;
    }
    return { activities, details, activityPartners, published };
}

async function loadBudget(ctx, names) {
    const items = await BudgetItem.find({ agency_id: ctx.agencyId }, { sort: { id: 1 } });
    const costRows = await ActualCost.find({ agency_id: ctx.agencyId }, { sort: { incurred_on: 1 } });
    const costs = byKey(costRows, 'budget_item_id');
    const receiptIds = costRows.map((c) => c.receipt_document_id).filter(Boolean);
    const linked = Object.fromEntries((await Resource.find({ agency_id: ctx.agencyId }, { select: 'name budget_item_id' })).filter((r) => r.budget_item_id).map((r) => [r.budget_item_id, r.name]));
    const receipts = Object.fromEntries((receiptIds.length ? await Document.find({ id: receiptIds }, { select: 'file_name' }) : []).map((d) => [d.id, d]));
    const annualRows = await AnnualBudget.find({ agency_id: ctx.agencyId });
    const year = annualRows.length ? Math.max(...annualRows.map((r) => r.year)) : new Date().getFullYear();
    return {
        items: items.map((i) => {
            const paid = costs[i.id] ?? [];
            const last = paid[paid.length - 1];
            const receipt = last?.receipt_document_id ? receipts[last.receipt_document_id] : null;
            return {
                ...(receipt ? { receipt: receipt.file_name, receiptUrl: `/api/workspace/files/document/${receipt.id}` } : {}),
                ...(last?.remarks ? { remarks: last.remarks } : {}),
                ...(linked[i.id] ? { resource: linked[i.id] } : {}),
                id: i.id,
                activityId: i.activity_id,
                category: names.categories[i.category_id] ?? 'Other',
                item: i.description,
                qty: i.qty,
                unit: i.unit_cost,
                funding: names.funding[i.funding_source_id] ?? '',
                ...(paid.length ? { actual: sum(paid, 'amount'), actualDate: isoDate(paid[paid.length - 1].incurred_on) } : {}),
            };
        }),
        annual: sum(annualRows.filter((r) => r.year === year), 'amount'),
        annualYear: year,
    };
}

async function loadPlans(ctx, names) {
    const rows = await CalendarEntry.find({ agency_id: ctx.agencyId }, { sort: { planned_start: 1 } });
    return {
        plans: rows.map((p) => ({
            id: p.id, title: p.title, type: names.types[p.activity_type_id] ?? '', start: isoDate(p.planned_start), end: isoDate(p.planned_end),
            venue: p.planned_venue ?? '', funding: names.funding[p.funding_source_id] ?? '',
        })),
        planPublished: Object.fromEntries(rows.map((p) => [`p${p.id}`, !!p.published])),
    };
}

/** 'Female' / 'Male' / 'Not stated', however the app or a seed wrote it. */
const sexOf = (value) => {
    const v = String(value ?? '').trim().toLowerCase();
    return v.startsWith('f') ? 'Female' : v.startsWith('m') ? 'Male' : 'Not stated';
};

/** Completed years on the given day. The console receives the age only, never the birth date. */
const ageOf = (birthDate, today) => {
    if (!birthDate) return null;
    const born = isoDate(birthDate);
    return Number(today.slice(0, 4)) - Number(born.slice(0, 4)) - (today.slice(5) < born.slice(5) ? 1 : 0);
};

async function loadPeople(ctx, categoryNames) {
    const role = await AgencyRole.findOne({ agency_id: ctx.agencyId, name: PARTICIPANT_ROLE });
    if (!role) return [];
    const memberships = await AgencyMembership.find({ agency_id: ctx.agencyId, role_id: role.id }, { sort: { joined_at: 1 } });
    if (!memberships.length) return [];
    const userIds = memberships.map((m) => m.user_id);
    const [users, profiles, registrations, redemptions, sessions, attendance, certificates, submittedPlans] = await Promise.all([
        User.find({ id: userIds }),
        ParticipantProfile.find({ user_id: userIds }),
        Registration.find({ agency_id: ctx.agencyId, user_id: userIds }),
        InvitationRedemption.find({ user_id: userIds }),
        Session.find({ agency_id: ctx.agencyId }, { select: 'activity_id session_date' }),
        Attendance.find({ agency_id: ctx.agencyId, direction: 'in' }, { select: 'session_id user_id' }),
        Certificate.find({ agency_id: ctx.agencyId, user_id: userIds, status: 'released' }),
        ReentryPlan.find({ agency_id: ctx.agencyId, user_id: userIds, status: 'submitted' }, { select: 'activity_id user_id' }),
    ]);
    const certKey = Object.fromEntries(certificates.map((c) => [`${c.activity_id}:${c.user_id}`, c]));
    const planned = new Set(submittedPlans.map((p) => `${p.activity_id}:${p.user_id}`));
    const userById = Object.fromEntries(users.map((u) => [u.id, u]));
    const profileById = Object.fromEntries(profiles.map((p) => [p.user_id, p]));
    const regs = byKey(registrations, 'user_id');
    const redeemed = new Set(redemptions.map((r) => r.user_id));
    const today = isoDate(new Date());
    const heldSessions = byKey(sessions.filter((s) => isoDate(s.session_date) <= today), 'activity_id');
    const attended = byKey(attendance, 'user_id');

    return memberships.filter((m) => userById[m.user_id]).map((m) => {
        const u = userById[m.user_id];
        const p = profileById[u.id];
        const invited = m.status === 'invited';
        const mine = regs[u.id] ?? [];
        const held = mine.flatMap((r) => heldSessions[r.activity_id] ?? []);
        const present = new Set((attended[u.id] ?? []).map((a) => a.session_id));
        const hits = held.filter((s) => present.has(s.id)).length;
        return {
            id: m.id,
            userId: u.id,
            name: invited ? '' : fullName(u),
            email: u.email,
            agency: m.affiliation ?? '',
            category: categoryNames[m.category_id] ?? '',
            location: [p?.municipality, p?.province].filter(Boolean).join(', '),
            sex: sexOf(p?.sex),
            age: ageOf(p?.birth_date, today),
            // one line per activity joined: the participant's training history
            history: mine.map((r) => {
                const sessionsHeld = heldSessions[r.activity_id] ?? [];
                const cert = certKey[`${r.activity_id}:${u.id}`];
                return {
                    activityId: r.activity_id,
                    held: sessionsHeld.length,
                    attended: sessionsHeld.filter((s) => present.has(s.id)).length,
                    reentry: planned.has(`${r.activity_id}:${u.id}`),
                    certificateNo: cert?.certificate_no ?? null,
                    releasedOn: cert?.released_at ? isoDate(cert.released_at) : null,
                };
            }),
            status: MEMBERSHIP_STATUS_LABEL[m.status],
            activities: mine.length,
            attendance: held.length ? `${Math.round((hits / held.length) * 100)}%` : '—',
            activityIds: mine.map((r) => r.activity_id),
            registered: invited ? `Invited ${shortDate(m.joined_at)}` : shortDate(m.joined_at),
            source: redeemed.has(u.id) ? 'Invite link' : m.created_by === u.id ? 'Mobile app' : 'Added by admin',
        };
    });
}

async function loadInvites(ctx, categoryNames) {
    const rows = await Invitation.find({ agency_id: ctx.agencyId }, { sort: { created_at: -1 } });
    const used = byKey(rows.length ? await InvitationRedemption.find({ invitation_id: rows.map((r) => r.id) }) : [], 'invitation_id');
    return rows.map((i) => ({
        id: i.id, code: i.code, category: categoryNames[i.category_id] ?? NO_CATEGORY,
        expires: isoDate(i.expires_at), limit: i.max_uses, used: (used[i.id] ?? []).length,
    }));
}

async function loadNotifications(ctx) {
    const rows = await Notification.find({ user_id: ctx.userId }, { sort: { created_at: -1 }, limit: 50 });
    return rows.filter((n) => n.agency_id === null || n.agency_id === ctx.agencyId).map((n) => ({
        id: n.id, title: n.title, text: n.body, time: relativeTime(n.created_at), to: n.link ?? '', read: !!n.read_at,
    }));
}

/**
 * Figures for the Dashboard and Reports, per activity, so the console can total any selection of activities:
 * sessions held, attendance (check-ins of registered people at held sessions), reentry plans and feedback.
 * participantIds are user ids only (for counting unique participants), never names.
 */
async function loadAnalytics(ctx) {
    const [sessions, registrations, attendance, feedbacks, plans, questions] = await Promise.all([
        Session.find({ agency_id: ctx.agencyId }, { select: 'activity_id session_date start_time speaker resource_person_id' }),
        Registration.find({ agency_id: ctx.agencyId }, { select: 'activity_id user_id' }),
        Attendance.find({ agency_id: ctx.agencyId, direction: 'in' }, { select: 'session_id user_id' }),
        Feedback.find({ agency_id: ctx.agencyId }, { select: 'session_id user_id rating' }),
        ReentryPlan.find({ agency_id: ctx.agencyId, status: 'submitted' }, { select: 'activity_id user_id' }),
        FeedbackQuestion.find({ agency_id: ctx.agencyId, criterion: ['content', 'speaker', 'venue'] }, { select: 'criterion qtype' }),
    ]);
    const answers = questions.length && feedbacks.length
        ? await FeedbackAnswer.find({ question_id: questions.map((q) => q.id) }, { select: 'feedback_id question_id rating_value' })
        : [];
    const now = Date.now();
    const held = sessions.filter((s) => new Date(`${isoDate(s.session_date)}T${String(s.start_time).slice(0, 5)}:00+08:00`).getTime() <= now);
    const activityOf = Object.fromEntries(sessions.map((s) => [s.id, s.activity_id]));
    const heldBy = byKey(held, 'activity_id');
    const regsBy = byKey(registrations, 'activity_id');
    const criterionOf = Object.fromEntries(questions.filter((q) => ['rating', 'stars', 'emoji', 'agree'].includes(q.qtype)).map((q) => [q.id, q.criterion]));
    const feedbackActivity = Object.fromEntries(feedbacks.map((f) => [f.id, activityOf[f.session_id]]));

    const out = {};
    const entry = (id) => (out[id] ??= {
        sessionsHeld: 0, attendanceHits: 0, attendancePossible: 0, registered: 0, participantIds: [], reentrySubmitted: 0,
        // criteria triples are [sum of ratings, answers, answers of 4 or 5]
        feedback: { responses: 0, eligible: 0, ratingSum: 0, rated: 0, satisfied: 0, criteria: { content: [0, 0, 0], speaker: [0, 0, 0], venue: [0, 0, 0] } },
        speakers: {},
    });
    for (const [activityId, regs] of Object.entries(regsBy)) {
        const e = entry(activityId);
        e.registered = regs.length;
        e.participantIds = regs.map((r) => r.user_id);
    }
    for (const [activityId, list] of Object.entries(heldBy)) {
        const e = entry(activityId);
        e.sessionsHeld = list.length;
        e.attendancePossible = list.length * e.registered;
        e.feedback.eligible = list.length * e.registered;
    }
    const heldIds = new Set(held.map((s) => s.id));
    const seen = new Set();
    for (const a of attendance) {
        const key = `${a.session_id}:${a.user_id}`;
        if (!heldIds.has(a.session_id) || seen.has(key)) continue;
        seen.add(key);
        entry(activityOf[a.session_id]).attendanceHits += 1;
    }
    for (const f of feedbacks) {
        const e = entry(activityOf[f.session_id]);
        e.feedback.responses += 1;
        e.feedback.ratingSum += Number(f.rating) || 0;
        if (Number(f.rating) > 0) {
            e.feedback.rated += 1;
            if (Number(f.rating) >= 4) e.feedback.satisfied += 1;
        }
    }
    // resource persons: how many sessions each held, and how participants rated those sessions
    const personIds = held.filter((s) => !s.speaker && s.resource_person_id).map((s) => s.resource_person_id);
    const persons = Object.fromEntries((personIds.length ? await User.find({ id: personIds }) : []).map((u) => [u.id, fullName(u)]));
    const speakerOf = {};
    for (const s of held) {
        const name = (s.speaker || persons[s.resource_person_id] || '').trim();
        if (!name) continue;
        const row = (entry(s.activity_id).speakers[name] ??= { sessions: 0, ratingSum: 0, ratings: 0 });
        row.sessions += 1;
        speakerOf[s.id] = row;
    }
    for (const f of feedbacks) {
        const row = speakerOf[f.session_id];
        if (!row || !(Number(f.rating) > 0)) continue;
        row.ratingSum += Number(f.rating);
        row.ratings += 1;
    }
    for (const a of answers) {
        const c = criterionOf[a.question_id];
        const activityId = feedbackActivity[a.feedback_id];
        if (!c || activityId == null || a.rating_value == null) continue;
        const pair = entry(activityId).feedback.criteria[c];
        pair[0] += a.rating_value;
        pair[1] += 1;
        if (a.rating_value >= 4) pair[2] += 1;
    }
    for (const p of plans) entry(p.activity_id).reentrySubmitted += 1;
    return out;
}

async function loadState(ctx) {
    const agency = await Agency.findById(ctx.agencyId);
    const [categories, partners, funding, types, budgetCategories] = await Promise.all([
        ParticipantCategory.find({ agency_id: ctx.agencyId }, { sort: { id: 1 } }),
        PartnerAgency.find({ agency_id: ctx.agencyId }, { sort: { is_self: -1, id: 1 } }),
        FundingSource.find({ agency_id: ctx.agencyId }, { sort: { id: 1 } }),
        ActivityType.find({ agency_id: ctx.agencyId }, { sort: { id: 1 } }),
        BudgetCategory.find({ agency_id: ctx.agencyId }, { sort: { id: 1 } }),
    ]);
    const nameMap = (rows) => Object.fromEntries(rows.map((r) => [r.id, r.name]));
    const names = { types: nameMap(types), funding: nameMap(funding), categories: nameMap(budgetCategories) };
    const categoryNames = nameMap(categories);

    const [profile, acts, budget, plans, people, invites, notifications, analytics, followers] = await Promise.all([
        loadProfile(agency),
        loadActivities(ctx, agency, names),
        loadBudget(ctx, names),
        loadPlans(ctx, names),
        loadPeople(ctx, categoryNames),
        loadInvites(ctx, categoryNames),
        loadNotifications(ctx),
        loadAnalytics(ctx),
        AgencyFollower.countDocuments({ agency_id: ctx.agencyId }),
    ]);

    return {
        ...profile,
        followers,
        analytics,
        categories: categories.map((c) => ({ id: c.id, name: c.name, archived: !!c.archived })),
        partners: partners.map((p) => ({ id: p.id, name: p.name, type: PARTNER_TYPE_LABEL[p.type], own: !!p.is_self, archived: !!p.archived })),
        fundingSources: funding.map((f) => ({ id: f.id, name: f.name, partnerId: f.partner_id ?? null, archived: !!f.archived })),
        activityTypes: types.map((t) => t.name),
        budgetCategories: budgetCategories.map((c) => c.name),
        activities: acts.activities,
        details: acts.details,
        activityPartners: acts.activityPartners,
        published: { ...acts.published, ...plans.planPublished },
        plans: plans.plans,
        items: budget.items,
        annual: budget.annual,
        annualYear: budget.annualYear,
        people,
        invites,
        notifications,
    };
}

const respond = async (response, ctx, status = HTTP_STATUS.OK, extra = {}) => response.status(status).json({ ...(await loadState(ctx)), ...extra });

/** Wraps a handler: runs it, then answers with the fresh state (plus whatever the handler returns). */
const handler = (fn, status) => async (request, response, next) => {
    try {
        const extra = await fn(request.agency, request.body || {}, request.params);
        await respond(response, request.agency, status, extra || {});
    } catch (error) {
        next(error);
    }
};

/* ── activity helpers ─────────────────────────────────────────────────── */

async function replaceLines(Model, ctx, activityId, lines) {
    await Model.deleteMany({ activity_id: activityId });
    const clean = (Array.isArray(lines) ? lines : []).map((t) => String(t).trim()).filter(Boolean).slice(0, 50);
    if (clean.length) {
        await Model.insertMany(clean.map((t, i) => ({ agency_id: ctx.agencyId, activity_id: activityId, text: t.slice(0, 500), sort_order: i, created_by: ctx.userId })));
    }
}

/** Saves the "details" of an activity (description, funding, lead, topics, objectives, outcomes, program flow…). */
async function saveDetails(ctx, activity, d) {
    const programFlow = d.programFlow && typeof d.programFlow === 'object'
        ? {
            file: text(d.programFlow.file, { max: 255 }), type: text(d.programFlow.type, { max: 100 }), size: text(d.programFlow.size, { max: 32 }), uploaded: text(d.programFlow.uploaded, { max: 32 }),
            // the uploaded file, kept with the activity's documents
            ...(Number.isInteger(d.programFlow.docId) ? { docId: d.programFlow.docId } : {}),
        }
        : null;
    const topics = text(d.topics, { max: 2000, label: 'Topics' });
    await Activity.findByIdAndUpdate(activity.id, {
        description: text(d.description, { max: 10000, label: 'Description' }) || null,
        audience: text(d.audience, { max: 255, label: 'Audience' }) || null,
        topic: topics.slice(0, 255) || null,
        funding_source_id: d.funding ? await idByName(FundingSource, ctx, d.funding, { what: 'funding source' }) : null,
        details: {
            ...(activity.details ?? {}),
            lead: text(d.lead, { max: 255, label: 'Activity lead' }),
            agencies: text(d.agencies, { max: 255 }),
            documentation: text(d.documentation, { max: 255, label: 'Documentation' }),
            topics,
            programFlow,
        },
        updated_by: ctx.userId,
    });
    if (d.objectives !== undefined) await replaceLines(ActivityObjective, ctx, activity.id, d.objectives);
    if (d.outcomes !== undefined) await replaceLines(ActivityOutcome, ctx, activity.id, d.outcomes);
}

async function replacePartners(ctx, activityId, rows) {
    const list = Array.isArray(rows) ? rows : [];
    const seen = new Set();
    const clean = [];
    for (const r of list) {
        const partner = await own(PartnerAgency, ctx, r.partnerId, 'Partner');
        if (seen.has(partner.id)) continue;
        seen.add(partner.id);
        clean.push({
            agency_id: ctx.agencyId, activity_id: activityId, partner_id: partner.id,
            role: codeOf(PARTNER_ROLE, r.role, 'partner role'), notes: text(r.notes, { max: 1000 }) || null, created_by: ctx.userId,
        });
    }
    await ActivityPartner.deleteMany({ activity_id: activityId });
    if (clean.length) await ActivityPartner.insertMany(clean);
}

async function budgetFields(ctx, b) {
    const qty = Number(b.qty);
    const unit = Number(b.unit);
    if (!(qty > 0) || !(unit >= 0)) throw new AppError('Enter a quantity and a unit cost.', HTTP_STATUS.BAD_REQUEST);
    return {
        category_id: await idByName(BudgetCategory, ctx, b.category || 'Other', { create: true }),
        description: text(b.item, { max: 255, required: true, label: 'Item' }),
        qty,
        unit_cost: unit,
        funding_source_id: b.funding ? await idByName(FundingSource, ctx, b.funding, { what: 'funding source' }) : null,
    };
}

const joinCode = (shortName) => `${shortName}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`.slice(0, 32);

/* ── handlers ─────────────────────────────────────────────────────────── */

const WorkspaceController = {

    // GET /api/workspace/state
    getState: async (request, response, next) => {
        try {
            await respond(response, request.agency);
        } catch (error) {
            next(error);
        }
    },

    /* Settings → Agency profile:  PUT /profile { name, mission, vision, values: 'A; B', mandate, description,
       contact (email), website, phone, address, officeHours } */
    updateProfile: handler(async (ctx, b) => {
        const name = text(b.name, { max: 255, required: true, label: 'Agency name' });
        const agency = await Agency.findById(ctx.agencyId);
        const contactEmail = b.contact === undefined ? agency.contact_email : text(b.contact, { max: 255, label: 'Contact email' }).toLowerCase() || null;
        if (contactEmail && !EMAIL_PATTERN.test(contactEmail)) throw new AppError('Enter a valid contact email address.', HTTP_STATUS.BAD_REQUEST);
        const contact = { ...(agency.contact ?? {}) };
        for (const [field, key, label] of [['website', 'website', 'Website'], ['phone', 'phone', 'Phone number'], ['address', 'address', 'Address'], ['officeHours', 'hours', 'Office hours']]) {
            if (b[field] !== undefined) contact[key] = text(b[field], { max: 255, label });
        }
        if (name !== agency.name && await Agency.exists({ name })) {
            throw new AppError('Another agency already uses this name.', HTTP_STATUS.CONFLICT);
        }
        await Agency.findByIdAndUpdate(ctx.agencyId, {
            name,
            mission: text(b.mission, { max: 5000 }) || null,
            vision: text(b.vision, { max: 5000 }) || null,
            mandate: text(b.mandate, { max: 5000 }) || null,
            description: text(b.description, { max: 5000 }) || null,
            values: String(b.values ?? '').split(';').map((v) => v.trim()).filter(Boolean),
            contact_email: contactEmail,
            contact,
            updated_by: ctx.userId,
        });
        // keep the agency's own partner entry named like the agency
        await PartnerAgency.updateMany({ agency_id: ctx.agencyId, is_self: true }, { name, updated_by: ctx.userId });
        await audit(ctx, 'agency.profile_updated', 'agency', name);
    }),

    /**
     * Settings → Branding:  PUT /branding { name, description, brand: { preset, h, s, l, tint }, logo, cover }
     * logo / cover: a data URL (new image), the current URL (unchanged), or null (removed).
     */
    updateBranding: handler(async (ctx, b) => {
        const agency = await Agency.findById(ctx.agencyId);
        const image = async (value, current, label) => {
            if (value === null || value === '') return null;
            if (typeof value === 'string' && value.startsWith('data:')) {
                const ext = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }[/^data:([^;,]+)/.exec(value)?.[1]];
                if (!ext) throw new AppError(`${label} must be a PNG, JPG or WebP image.`, HTTP_STATUS.BAD_REQUEST);
                const file = await saveUpload({ name: `${label.toLowerCase()}.${ext}`, data: value }, { folder: 'branding', maxBytes: 5 * 1048576, label });
                return `/api/public/files/${file.file_ref}`;
            }
            return current;
        };
        const brand = b.brand && typeof b.brand === 'object'
            // keep what the record holds besides the web colour, such as the mobile app's colours
            ? { ...agency.brand, preset: text(b.brand.preset, { max: 32 }), h:Number(b.brand.h) || 0, s: Number(b.brand.s) || 0, l: Number(b.brand.l) || 0, tint: !!b.brand.tint }
            : agency.brand;
        await Agency.findByIdAndUpdate(ctx.agencyId, {
            name: text(b.name ?? agency.name, { max: 255, required: true, label: 'Agency name' }),
            description: text(b.description ?? agency.description, { max: 5000 }) || null,
            brand,
            logo_url: await image(b.logo, agency.logo_url, 'Logo'),
            cover_url: await image(b.cover, agency.cover_url, 'Cover photo'),
            updated_by: ctx.userId,
        });
        await audit(ctx, 'agency.branding_updated', 'agency', agency.name);
    }),

    /* Settings → Participant categories */
    createCategory: handler(async (ctx, b) => {
        const name = text(b.name, { required: true, label: 'Category name' });
        if (await ParticipantCategory.exists({ agency_id: ctx.agencyId, name })) throw new AppError('This category already exists.', HTTP_STATUS.CONFLICT);
        const row = await ParticipantCategory.create({ agency_id: ctx.agencyId, name, archived: false, created_by: ctx.userId });
        return { created: row.id };
    }, HTTP_STATUS.CREATED),
    updateCategory: handler(async (ctx, b, p) => {
        const row = await own(ParticipantCategory, ctx, p.id, 'Category');
        await ParticipantCategory.findByIdAndUpdate(row.id, {
            ...(b.name !== undefined ? { name: text(b.name, { required: true, label: 'Category name' }) } : {}),
            ...(b.archived !== undefined ? { archived: !!b.archived } : {}),
            updated_by: ctx.userId,
        });
    }),

    /* Settings → Partner agencies */
    createPartner: handler(async (ctx, b) => {
        const name = text(b.name, { required: true, label: 'Partner name' });
        const existing = (await PartnerAgency.find({ agency_id: ctx.agencyId })).find((x) => x.name.toLowerCase() === name.toLowerCase());
        if (existing) {
            if (existing.archived) await PartnerAgency.findByIdAndUpdate(existing.id, { archived: false, updated_by: ctx.userId });
            return { created: existing.id };
        }
        const row = await PartnerAgency.create({
            agency_id: ctx.agencyId, name, type: codeOf(PARTNER_TYPE, b.type, 'organization type'), is_self: false, archived: false, created_by: ctx.userId,
        });
        return { created: row.id };
    }, HTTP_STATUS.CREATED),
    updatePartner: handler(async (ctx, b, p) => {
        const row = await own(PartnerAgency, ctx, p.id, 'Partner');
        await PartnerAgency.findByIdAndUpdate(row.id, {
            ...(b.name !== undefined ? { name: text(b.name, { required: true, label: 'Partner name' }) } : {}),
            ...(b.type !== undefined ? { type: codeOf(PARTNER_TYPE, b.type, 'organization type') } : {}),
            ...(b.archived !== undefined && !row.is_self ? { archived: !!b.archived } : {}),
            updated_by: ctx.userId,
        });
    }),

    /* Settings → Funding sources */
    createFunding: handler(async (ctx, b) => {
        const name = text(b.name, { required: true, label: 'Funding source' });
        if (await FundingSource.exists({ agency_id: ctx.agencyId, name })) throw new AppError('This funding source already exists.', HTTP_STATUS.CONFLICT);
        const partnerId = b.partnerId == null ? null : (await own(PartnerAgency, ctx, b.partnerId, 'Partner')).id;
        const row = await FundingSource.create({ agency_id: ctx.agencyId, name, partner_id: partnerId, archived: false, created_by: ctx.userId });
        return { created: row.id };
    }, HTTP_STATUS.CREATED),
    updateFunding: handler(async (ctx, b, p) => {
        const row = await own(FundingSource, ctx, p.id, 'Funding source');
        await FundingSource.findByIdAndUpdate(row.id, {
            ...(b.name !== undefined ? { name: text(b.name, { required: true, label: 'Funding source' }) } : {}),
            ...(b.partnerId !== undefined ? { partner_id: b.partnerId == null ? null : (await own(PartnerAgency, ctx, b.partnerId, 'Partner')).id } : {}),
            ...(b.archived !== undefined ? { archived: !!b.archived } : {}),
            updated_by: ctx.userId,
        });
    }),

    /* Calendar:  plans are planned events that are not activities yet */
    createPlan: handler(async (ctx, b) => {
        const start = date(b.start, 'Start date');
        const end = date(b.end || b.start, 'End date');
        if (end < start) throw new AppError('The end date is before the start date.', HTTP_STATUS.BAD_REQUEST);
        const row = await CalendarEntry.create({
            agency_id: ctx.agencyId,
            title: text(b.title, { required: true, label: 'Title' }),
            activity_type_id: await idByName(ActivityType, ctx, b.type, { create: true }),
            funding_source_id: b.funding ? await idByName(FundingSource, ctx, b.funding, { what: 'funding source' }) : null,
            planned_start: start,
            planned_end: end,
            planned_venue: text(b.venue, { label: 'Venue' }) || null,
            status: 'planned',
            published: false,
            created_by: ctx.userId,
        });
        return { created: row.id };
    }, HTTP_STATUS.CREATED),
    deletePlan: handler(async (ctx, b, p) => {
        const row = await own(CalendarEntry, ctx, p.id, 'Planned event');
        await Activity.updateMany({ calendar_entry_id: row.id }, { calendar_entry_id: null });
        await CalendarEntry.findByIdAndDelete(row.id);
    }),

    // PUT /published { key: 'a12' | 'p3', value }  - publish an activity or planned event to participants
    setPublished: handler(async (ctx, b) => {
        const m = /^([ap])(\d+)$/.exec(String(b.key ?? ''));
        if (!m) throw new AppError('Unknown event.', HTTP_STATUS.BAD_REQUEST);
        if (m[1] === 'a') await Activity.findByIdAndUpdate((await own(Activity, ctx, m[2], 'Activity')).id, { is_public: !!b.value, updated_by: ctx.userId });
        else await CalendarEntry.findByIdAndUpdate((await own(CalendarEntry, ctx, m[2], 'Planned event')).id, { published: !!b.value, updated_by: ctx.userId });
    }),

    // PUT /annual { amount }  - the agency's annual training budget (current budget year)
    setAnnual: handler(async (ctx, b) => {
        const amount = Number(b.amount);
        if (!(amount > 0)) throw new AppError('Enter the annual budget.', HTTP_STATUS.BAD_REQUEST);
        const rows = await AnnualBudget.find({ agency_id: ctx.agencyId });
        const year = rows.length ? Math.max(...rows.map((r) => r.year)) : new Date().getFullYear();
        const funding = (await FundingSource.find({ agency_id: ctx.agencyId, archived: false }, { sort: { id: 1 }, limit: 1 }))[0];
        const type = (await ActivityType.find({ agency_id: ctx.agencyId }, { sort: { id: 1 }, limit: 1 }))[0];
        if (!funding || !type) throw new AppError('Add a funding source and an activity type first.', HTTP_STATUS.CONFLICT);
        await AnnualBudget.deleteMany({ agency_id: ctx.agencyId, year });
        await AnnualBudget.create({ agency_id: ctx.agencyId, funding_source_id: funding.id, activity_type_id: type.id, year, amount, created_by: ctx.userId });
        await audit(ctx, 'budget.annual_set', 'annual_budget', String(year), `Amount: ${amount}`);
    }),

    /**
     * POST /activities { activity: { title, type, venue, status, capacity, start, end }, budget: [{ category, item, qty, unit, funding }],
     *                    details: {...}, partners: [{ partnerId, role }], planId }
     */
    createActivity: handler(async (ctx, b) => {
        const a = b.activity || {};
        const agency = await Agency.findById(ctx.agencyId);
        const title = text(a.title, { required: true, label: 'Title' });
        const status = codeOf(ACTIVITY_STATUS, a.status || 'Draft', 'status');
        const datesTbd = !a.start || !a.end;
        if (datesTbd && status !== 'draft') throw new AppError('Set the start and end dates.', HTTP_STATUS.BAD_REQUEST);
        const start = datesTbd ? isoDate(new Date()) : date(a.start, 'Start date');
        const end = datesTbd ? start : date(a.end, 'End date');
        if (end < start) throw new AppError('The end date is before the start date.', HTTP_STATUS.BAD_REQUEST);
        const venue = text(a.venue, { label: 'Venue' });
        if (!venue && status !== 'draft') throw new AppError('Venue is required.', HTTP_STATUS.BAD_REQUEST);

        const activity = await Activity.create({
            agency_id: ctx.agencyId,
            activity_type_id: await idByName(ActivityType, ctx, a.type, { create: true }),
            title,
            venue: venue || 'To be announced',
            start_date: start,
            end_date: end,
            max_participants: Number(a.capacity) > 0 ? Math.round(Number(a.capacity)) : null,
            is_public: false,
            status,
            join_code: joinCode(agency.short_name),
            details: { datesTbd },
            created_by: ctx.userId,
        });
        if (b.details) await saveDetails(ctx, activity, b.details);
        if (b.partners) await replacePartners(ctx, activity.id, b.partners);
        for (const line of Array.isArray(b.budget) ? b.budget : []) {
            await BudgetItem.create({ agency_id: ctx.agencyId, activity_id: activity.id, ...(await budgetFields(ctx, line)), created_by: ctx.userId });
        }
        if (b.planId) {
            const plan = await CalendarEntry.findOne({ id: toId(b.planId, 'Planned event not found'), agency_id: ctx.agencyId });
            if (plan) await CalendarEntry.findByIdAndDelete(plan.id);
        }
        await audit(ctx, 'activity.created', 'activity', title, `Status: ${status}`);
        return { created: activity.id };
    }, HTTP_STATUS.CREATED),

    /**
     * PATCH /activities/:id { title, type, venue, status, capacity, start, end }
     * status: 'Automatic' (follow the dates), or Upcoming / Ongoing / Completed set by hand, or Draft / Cancelled.
     */
    updateActivity: handler(async (ctx, b, p) => {
        const activity = await own(Activity, ctx, p.id, 'Activity');
        const patch = { updated_by: ctx.userId };
        let details = { ...(activity.details ?? {}) };
        if (b.title !== undefined) patch.title = text(b.title, { required: true, label: 'Title' });
        if (b.venue !== undefined) patch.venue = text(b.venue, { required: true, label: 'Venue' });
        if (b.type !== undefined) patch.activity_type_id = await idByName(ActivityType, ctx, b.type, { create: true });
        if (b.capacity !== undefined) patch.max_participants = Number(b.capacity) > 0 ? Math.round(Number(b.capacity)) : null;
        if (b.start !== undefined || b.end !== undefined) {
            patch.start_date = date(b.start ?? isoDate(activity.start_date), 'Start date');
            patch.end_date = date(b.end ?? isoDate(activity.end_date), 'End date');
            if (patch.end_date < patch.start_date) throw new AppError('The end date is before the start date.', HTTP_STATUS.BAD_REQUEST);
            details = { ...details, datesTbd: false };
        }
        if (b.status !== undefined) {
            const automatic = b.status === 'Automatic';
            const status = automatic ? 'upcoming' : codeOf(ACTIVITY_STATUS, b.status, 'status');
            // leaving Draft schedules the activity, so it needs its dates and venue
            if (status !== 'draft' && status !== 'cancelled') {
                if (details.datesTbd) throw new AppError('Set the start and end dates before scheduling this activity.', HTTP_STATUS.BAD_REQUEST);
                if ((patch.venue ?? activity.venue) === 'To be announced') throw new AppError('Set the venue before scheduling this activity.', HTTP_STATUS.BAD_REQUEST);
            }
            patch.status = status;
            details = { ...details, statusMode: automatic ? 'auto' : 'manual' };
            const before = ACTIVITY_STATUS_LABEL[effectiveStatus(activity)];
            await audit(ctx, 'activity.status_changed', 'activity', activity.title, `${before} → ${automatic ? 'Automatic (follows the dates)' : b.status}`);
        }
        if (details !== activity.details) patch.details = details;
        await Activity.findByIdAndUpdate(activity.id, patch);
    }),

    // PUT /activities/:id/details { description, funding, lead, agencies, audience, topics, documentation, objectives, outcomes, programFlow }
    updateDetails: handler(async (ctx, b, p) => {
        await saveDetails(ctx, await own(Activity, ctx, p.id, 'Activity'), b);
    }),

    // PUT /activities/:id/partners { partners: [{ partnerId, role, notes }] }  - replaces the list
    updateActivityPartners: handler(async (ctx, b, p) => {
        const activity = await own(Activity, ctx, p.id, 'Activity');
        await replacePartners(ctx, activity.id, b.partners);
    }),

    /* Budget lines of an activity */
    // POST /budget-items { activityId, category, item, qty, unit, funding, resourceId }  - resourceId links a resource of the activity
    createBudgetItem: handler(async (ctx, b) => {
        const activity = await own(Activity, ctx, b.activityId, 'Activity');
        const resource = b.resourceId != null ? await Resource.findOne({ id: toId(b.resourceId, 'Resource not found'), activity_id: activity.id }) : null;
        if (b.resourceId != null && !resource) throw new AppError('Resource not found', HTTP_STATUS.NOT_FOUND);
        const row = await BudgetItem.create({ agency_id: ctx.agencyId, activity_id: activity.id, ...(await budgetFields(ctx, b)), created_by: ctx.userId });
        if (resource) await Resource.findByIdAndUpdate(resource.id, { budget_item_id: row.id, updated_by: ctx.userId });
        return { created: row.id };
    }, HTTP_STATUS.CREATED),
    deleteBudgetItem: handler(async (ctx, b, p) => {
        const row = await own(BudgetItem, ctx, p.id, 'Budget item');
        await ActualCost.deleteMany({ budget_item_id: row.id });
        await Resource.updateMany({ budget_item_id: row.id }, { budget_item_id: null });
        await BudgetItem.findByIdAndDelete(row.id);
    }),
    /**
     * PUT /budget-items/:id/actual { actual, actualDate, remarks, receipt: { name, data } }  - what was actually spent on the line.
     * A receipt is kept with the activity's documents (type Receipt). Without a new one, the earlier receipt stays.
     */
    recordActual: handler(async (ctx, b, p) => {
        const row = await own(BudgetItem, ctx, p.id, 'Budget item');
        const amount = Number(b.actual);
        if (!(amount >= 0)) throw new AppError('Enter the amount spent.', HTTP_STATUS.BAD_REQUEST);
        const previous = await ActualCost.find({ budget_item_id: row.id });
        let receiptId = previous.find((c) => c.receipt_document_id)?.receipt_document_id ?? null;
        if (b.receipt) {
            const file = await saveUpload(b.receipt, { folder: 'documents', allowed: ['pdf', 'jpg', 'jpeg', 'png'], maxBytes: 10 * 1048576, label: 'Receipt' });
            const doc = await Document.create({
                agency_id: ctx.agencyId, activity_id: row.activity_id, doc_type_id: await idByName(DocumentType, ctx, 'Receipt', { create: true }),
                uploaded_by: ctx.userId, file_name: file.file_name, file_ref: file.file_ref, size_bytes: file.size_bytes, note: `Receipt: ${row.description}`.slice(0, 255), uploaded_at: new Date(),
            });
            receiptId = doc.id;
        }
        await ActualCost.deleteMany({ budget_item_id: row.id });
        await ActualCost.create({
            agency_id: ctx.agencyId, budget_item_id: row.id, recorded_by: ctx.userId, amount, receipt_document_id: receiptId,
            incurred_on: b.actualDate ? date(b.actualDate, 'Date') : isoDate(new Date()), remarks: text(b.remarks, { max: 1000, label: 'Remarks' }) || null,
        });
    }),

    /**
     * POST /participants/invite { email, category, activityId }
     * Adds a person to the participant registry (and to the activity, when given). Answers { result: 'invited' | 'exists' }.
     */
    invitePerson: handler(async (ctx, b) => {
        const email = text(b.email, { required: true, label: 'Email' }).toLowerCase();
        if (!EMAIL_PATTERN.test(email)) throw new AppError('Enter a valid email address.', HTTP_STATUS.BAD_REQUEST);
        const role = await participantRole(ctx.agencyId);
        const categoryId = b.category && b.category !== NO_CATEGORY ? await idByName(ParticipantCategory, ctx, b.category, { what: 'category' }) : null;
        const activity = b.activityId != null ? await own(Activity, ctx, b.activityId, 'Activity') : null;

        let user = await User.findByEmail(email);
        let result = 'invited';
        if (!user) {
            // Their name and details come later, when they finish their profile on the mobile app
            user = await User.create({
                email, password: await bcrypt.hash(tempPassword(), SALT), first_name: 'Invited', last_name: 'participant',
                status: 'active', is_super_admin: false, must_reset_password: true,
            });
        }
        const membership = await AgencyMembership.findOne({ agency_id: ctx.agencyId, user_id: user.id });
        if (membership) result = 'exists';
        else {
            await AgencyMembership.create({
                agency_id: ctx.agencyId, user_id: user.id, role_id: role.id, category_id: categoryId, status: 'invited', joined_at: new Date(), created_by: ctx.userId,
            });
        }
        if (activity && !(await Registration.exists({ activity_id: activity.id, user_id: user.id }))) {
            await Registration.create({ agency_id: ctx.agencyId, activity_id: activity.id, user_id: user.id, status: 'registered', registered_at: new Date(), created_by: ctx.userId });
            await joinActivityGroups(activity, user.id);
        }
        if (result === 'invited') await audit(ctx, 'participant.invited', 'user', email, activity ? `Activity: ${activity.title}` : null);
        return { result };
    }),

    /* Invite codes (Participants → Invite links) */
    createInvite: handler(async (ctx, b) => {
        const code = text(b.code, { max: 64, required: true, label: 'Code' }).toUpperCase();
        if (await Invitation.exists({ code })) throw new AppError('This code is already used. Generate another one.', HTTP_STATUS.CONFLICT);
        const limit = Math.round(Number(b.limit));
        if (!(limit > 0)) throw new AppError('Enter how many people can use the code.', HTTP_STATUS.BAD_REQUEST);
        const row = await Invitation.create({
            agency_id: ctx.agencyId,
            code,
            role_id: (await participantRole(ctx.agencyId)).id,
            category_id: b.category && b.category !== NO_CATEGORY ? await idByName(ParticipantCategory, ctx, b.category, { what: 'category' }) : null,
            expires_at: new Date(`${date(b.expires, 'Expiry date')}T23:59:59+08:00`),
            max_uses: limit,
            created_by: ctx.userId,
        });
        return { created: row.id };
    }, HTTP_STATUS.CREATED),
    deleteInvite: handler(async (ctx, b, p) => {
        const row = await own(Invitation, ctx, p.id, 'Invite code');
        await InvitationRedemption.deleteMany({ invitation_id: row.id });
        await Invitation.findByIdAndDelete(row.id);
    }),

    // PUT /notifications/read { ids: [..] } or { all: true }
    readNotifications: handler(async (ctx, b) => {
        const mine = (await Notification.find({ user_id: ctx.userId, read_at: null })).filter((n) => n.agency_id === null || n.agency_id === ctx.agencyId);
        const ids = b.all ? mine.map((n) => n.id) : (Array.isArray(b.ids) ? b.ids.map(Number) : []).filter((id) => mine.some((n) => n.id === id));
        if (ids.length) await Notification.updateMany({ id: ids }, { read_at: new Date() });
    }),
};

module.exports = WorkspaceController;
