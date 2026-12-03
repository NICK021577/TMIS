const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const User = require('../models/userModel');
const Agency = require('../models/agencyModel');
const AgencyRole = require('../models/agencyRoleModel');
const AgencyMembership = require('../models/agencyMembershipModel');
const AgencyFollower = require('../models/agencyFollowerModel');
const ParticipantProfile = require('../models/participantProfileModel');
const ParticipantCategory = require('../models/participantCategoryModel');
const PartnerAgency = require('../models/partnerAgencyModel');
const FundingSource = require('../models/fundingSourceModel');
const ActivityType = require('../models/activityTypeModel');
const Activity = require('../models/activityModel');
const ActivityObjective = require('../models/activityObjectiveModel');
const ActivityOutcome = require('../models/activityOutcomeModel');
const ActivityPartner = require('../models/activityPartnerModel');
const Staffing = require('../models/staffingModel');
const Registration = require('../models/registrationModel');
const Session = require('../models/sessionModel');
const Attendance = require('../models/attendanceModel');
const Material = require('../models/materialModel');
const Feedback = require('../models/feedbackModel');
const FeedbackQuestion = require('../models/feedbackQuestionModel');
const FeedbackAnswer = require('../models/feedbackAnswerModel');
const ReentryPlan = require('../models/reentryPlanModel');
const OutputSubmission = require('../models/outputSubmissionModel');
const Certificate = require('../models/certificateModel');
const CertificateRule = require('../models/certificateRuleModel');
const Invitation = require('../models/invitationModel');
const InvitationRedemption = require('../models/invitationRedemptionModel');
const Notification = require('../models/notificationModel');
const MessageGroup = require('../models/messageGroupModel');
const GroupMember = require('../models/groupMemberModel');
const Message = require('../models/messageModel');
const { HTTP_STATUS } = require('../config/constants');
const { SALT } = require('../config/config');
const { AppError } = require('../middleware/errorHandler');
const { PARTICIPANT_ROLE, ADMIN_ROLE } = require('../utils/workspace');
const { AGENCY_TYPE_LABEL, PARTNER_ROLE_LABEL } = require('../utils/labels');
const { isoDate, shortDate, clock, relativeTime, fullName } = require('../utils/format');
const { saveUpload, sendUpload, removeUpload, formatSize } = require('../utils/files');
const { completedSessionIds, feedbackProgress } = require('../utils/attendance');
const UserController = require('./userController');

/**
 * The participant (mobile) app: everything a participant sees and does, for the signed-in person only.
 *
 *   POST /api/mobile/register                     create an account (answers tokens, like sign-in)
 *   GET  /api/mobile/state                        profile, organizations, invitations, notifications
 *   ... see mobileRouter.js and the README for the full list.
 *
 * Shapes follow the app's screens (Unifyle_App/src/lib/types.ts). Files travel as data URLs, like the console.
 */

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const FILE_LIMIT = 10 * 1048576;
const VIDEO_LIMIT = 20 * 1048576;
// How long a check-in saved offline on a phone can wait before it is sent (OFFLINE_CHECKIN_HOURS in .env, default 72).
const OFFLINE_CHECKIN_HOURS = Math.max(1, Number(process.env.OFFLINE_CHECKIN_HOURS) || 72);
const FIVE_POINT = ['rating', 'stars', 'emoji', 'agree'];
const SESSION_KIND = { workshop: 'Workshop', practicum: 'Practicum', closing: 'Closing' };
const MATERIAL_TYPE = {
    ppt: ['PowerPoint', 'PPT'], pdf: ['PDF', 'PDF'], word: ['Word', 'DOC'], image: ['Image', 'IMG'], handout: ['Handout', 'HND'], link: ['Link', 'LINK'],
};
const OUTPUT_KIND = { Photo: 'photo', File: 'file', Video: 'video' };
const OUTPUT_LABEL = { photo: 'Photo', file: 'File', video: 'Video' };
const POINTS = [
    { key: 'amIn', period: 'AM', direction: 'in', name: 'Morning check-in' },
    { key: 'amOut', period: 'AM', direction: 'out', name: 'Morning check-out' },
    { key: 'pmIn', period: 'PM', direction: 'in', name: 'Afternoon check-in' },
    { key: 'pmOut', period: 'PM', direction: 'out', name: 'Afternoon check-out' },
];

/* ── small helpers ───────────────────────────────────────────────────── */

const bad = (message, details) => new AppError(message, HTTP_STATUS.BAD_REQUEST, details);
const notFound = (what) => new AppError(`${what} not found`, HTTP_STATUS.NOT_FOUND);
const byKey = (rows, key) => rows.reduce((map, row) => ((map[row[key]] ??= []).push(row), map), {});
const pad = (n) => String(n).padStart(2, '0');
const hhmm = (t) => String(t ?? '').slice(0, 5);
const at = (day, hm) => new Date(`${day}T${hm}:00+08:00`);
const today = () => isoDate(new Date());

function toId(value, what = 'Item') {
    const id = Number(value);
    if (!Number.isInteger(id) || id <= 0 || id > 2147483647) throw notFound(what);
    return id;
}

function text(value, { max = 255, required, label = 'This field' } = {}) {
    const v = String(value ?? '').trim();
    if (required && !v) throw bad(`${label} is required.`);
    if (v.length > max) throw bad(`${label} must be at most ${max} characters.`);
    return v;
}

/** "8:30 AM" from "08:30" */
function to12(t) {
    const [h, m] = hhmm(t).split(':').map(Number);
    return `${((h + 11) % 12) + 1}:${pad(m)} ${h >= 12 ? 'PM' : 'AM'}`;
}

/** "June 17–19, 2025" */
function dateRange(start, end) {
    const [sy, sm, sd] = isoDate(start).split('-').map(Number);
    const [ey, em, ed] = isoDate(end).split('-').map(Number);
    if (sy === ey && sm === em && sd === ed) return `${MONTHS[sm - 1]} ${sd}, ${sy}`;
    if (sy === ey && sm === em) return `${MONTHS[sm - 1]} ${sd}–${ed}, ${sy}`;
    if (sy === ey) return `${MONTHS[sm - 1]} ${sd} – ${MONTHS[em - 1]} ${ed}, ${sy}`;
    return `${MONTHS[sm - 1]} ${sd}, ${sy} – ${MONTHS[em - 1]} ${ed}, ${ey}`;
}
const monthDay = (iso) => `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8))}`;
const longDate = (d) => { const iso = isoDate(d); return `${monthDay(iso)}, ${iso.slice(0, 4)}`; };

/** "A, B and C" */
const listText = (items) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);
/** "Dr. Leonilo B. Castor" -> "LC" */
function initials(name) {
    const words = String(name).replace(/^(Dr|Engr|Mr|Ms|Mrs|Dir|Atty|Prof)\.?\s+/i, '').split(/\s+/).filter((w) => /^[A-Za-z]/.test(w) && !/^[A-Z]\.$/.test(w));
    if (!words.length) return '?';
    return (words[0][0] + (words.length > 1 ? words[words.length - 1][0] : '')).toUpperCase();
}

/** Same rule as the console (workspaceController.effectiveStatus): the dates decide unless set by hand. */
function effectiveStatus(a, day = today()) {
    const extra = a.details ?? {};
    if (a.status === 'draft' || a.status === 'cancelled' || extra.statusMode === 'manual' || extra.datesTbd) return a.status;
    const start = isoDate(a.start_date);
    const end = isoDate(a.end_date);
    return day < start ? 'upcoming' : day > end ? 'completed' : 'ongoing';
}
const STATUS_LABEL = { upcoming: 'Upcoming', ongoing: 'Ongoing', completed: 'Completed' };
const VISIBLE = (a) => ['upcoming', 'ongoing', 'completed'].includes(effectiveStatus(a));

/** Days of an activity: its dates, or details.days once the console added or removed a day. */
function daysOf(activity) {
    const extra = activity.details ?? {};
    if (extra.datesTbd) return [];
    let list = Array.isArray(extra.days) && extra.days.length ? [...extra.days].sort() : null;
    if (!list) {
        list = [];
        const d = new Date(`${isoDate(activity.start_date)}T00:00:00Z`);
        const last = new Date(`${isoDate(activity.end_date)}T00:00:00Z`);
        while (d <= last && list.length < 62) { list.push(d.toISOString().slice(0, 10)); d.setUTCDate(d.getUTCDate() + 1); }
    }
    return list.map((date, i) => ({ n: i + 1, date }));
}

/** The file of a stored row, for the app (it adds the server address and the Bearer token). */
function fileOf(kind, row, name) {
    const ext = String(name ?? '').split('.').pop().toLowerCase();
    const mime = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', mp4: 'video/mp4' }[ext];
    return { url: `/api/mobile/files/${kind}/${row.id}`, fileName: name ?? 'file', ...(mime ? { mime } : {}) };
}

/* ── the signed-in participant ───────────────────────────────────────── */

async function participantRoleIds() {
    const roles = await AgencyRole.find({ name: PARTICIPANT_ROLE }, { select: 'agency_id' });
    return roles.map((r) => r.id);
}

/** The person's membership in an agency as a participant, or null. */
async function membershipIn(userId, agencyId) {
    const roleIds = await participantRoleIds();
    const m = await AgencyMembership.findOne({ agency_id: agencyId, user_id: userId });
    return m && roleIds.includes(m.role_id) ? m : null;
}

/** An agency the participant is an active member of, or 404. */
async function memberAgency(userId, agencyId) {
    const id = toId(agencyId, 'Organization');
    const [agency, membership] = await Promise.all([Agency.findById(id), membershipIn(userId, id)]);
    if (!agency || agency.status !== 'active' || membership?.status !== 'active') throw notFound('Organization');
    return { agency, membership };
}

/** An activity the participant can open: in one of their organizations, visible, and public or registered. */
async function openActivity(userId, activityId) {
    const activity = await Activity.findById(toId(activityId, 'Activity'));
    if (!activity || !VISIBLE(activity)) throw notFound('Activity');
    const { agency, membership } = await memberAgency(userId, activity.agency_id);
    const registration = await Registration.findOne({ activity_id: activity.id, user_id: userId });
    if (!registration && !activity.is_public) throw notFound('Activity');
    return { activity, agency, membership, registration };
}

async function registeredActivity(userId, activityId) {
    const found = await openActivity(userId, activityId);
    if (!found.registration) throw new AppError('Register for this activity first.', HTTP_STATUS.FORBIDDEN);
    return found;
}

/* ── output shapes ───────────────────────────────────────────────────── */

function agencyOut(agency, membership, categoryName) {
    const mobile = agency.brand?.mobile ?? {};
    return {
        id: String(agency.id),
        name: agency.name,
        short: agency.short_name,
        role: PARTICIPANT_ROLE,
        region: agency.region,
        memberSince: membership?.joined_at ? shortDate(membership.joined_at) : '',
        category: categoryName || undefined,
        affiliation: membership?.affiliation ?? '',
        brand: mobile.color ?? agency.brand_color,
        ...(mobile.cardEnd ? { cardEnd: mobile.cardEnd } : {}),
        ...(mobile.logoColor ? { logoColor: mobile.logoColor } : {}),
    };
}

/** Activities as the app's cards show them. `counts` = registrations per activity, `mine` = activity ids registered. */
function activityOut(a, { typeName, counts, mine, now = new Date() }) {
    const status = effectiveStatus(a);
    const days = daysOf(a);
    const start = isoDate(a.start_date);
    const end = isoDate(a.end_date);
    const dayNow = days.findIndex((d) => d.date === isoDate(now)) + 1;
    const progress = status === 'ongoing'
        ? `Happening now${dayNow ? ` · Day ${dayNow} of ${days.length}` : ''}`
        : status === 'upcoming' ? `Starts ${monthDay(start)}` : `Completed · ${monthDay(end).slice(0, 3)} ${Number(end.slice(8))}`;
    const taken = counts[a.id] ?? 0;
    return {
        id: String(a.id),
        agencyId: String(a.agency_id),
        category: typeName[a.activity_type_id] ?? 'Activity',
        title: a.title,
        dates: dateRange(start, end),
        venue: a.venue,
        status: STATUS_LABEL[status] ?? 'Upcoming',
        progress,
        start,
        end,
        registered: mine.has(a.id),
        capacity: a.max_participants ? { max: a.max_participants, taken } : null,
        full: !!a.max_participants && taken >= a.max_participants,
    };
}

async function activityContext(rows, userId) {
    const ids = rows.map((a) => a.id).concat(0);
    const [types, regs] = await Promise.all([
        ActivityType.find({ id: [...new Set(rows.map((a) => a.activity_type_id))].concat(0) }),
        Registration.find({ activity_id: ids }, { select: 'activity_id user_id' }),
    ]);
    const counts = {};
    for (const r of regs) counts[r.activity_id] = (counts[r.activity_id] ?? 0) + 1;
    return {
        typeName: Object.fromEntries(types.map((t) => [t.id, t.name])),
        counts,
        mine: new Set(regs.filter((r) => r.user_id === userId).map((r) => r.activity_id)),
    };
}

/** Notification icon (Ionicons name) from what the notification is about. */
function iconOf(n) {
    const t = `${n.title} ${n.body}`.toLowerCase();
    if (/certificate/.test(t)) return 'ribbon-outline';
    if (/invitation|invited/.test(t)) return 'mail-unread-outline';
    if (/access removed|removed your access|suspended/.test(t)) return 'lock-closed-outline';
    if (/feedback/.test(t)) return 'chatbubble-ellipses-outline';
    if (/material|reentry|document|output/.test(t)) return 'document-text-outline';
    if (/registration|open|announcement|update/.test(t)) return 'megaphone-outline';
    if (/session|starts|begin|tomorrow|today/.test(t)) return 'time-outline';
    return 'notifications-outline';
}

/* ── state (home of the app) ─────────────────────────────────────────── */

async function loadState(userId) {
    const user = await User.findById(userId);
    if (!user) throw new AppError('Your session has ended. Sign in again.', HTTP_STATUS.UNAUTHORIZED);
    const roleIds = await participantRoleIds();
    const [profile, memberships, notifications] = await Promise.all([
        ParticipantProfile.findOne({ user_id: userId }),
        AgencyMembership.find({ user_id: userId }, { sort: { joined_at: 1, id: 1 } }),
        Notification.find({ user_id: userId }, { sort: { created_at: -1, id: -1 }, limit: 100 }),
    ]);
    const mine = memberships.filter((m) => roleIds.includes(m.role_id));
    const agencyIds = [...new Set([...mine.map((m) => m.agency_id), ...notifications.map((n) => n.agency_id).filter(Boolean)])].concat(0);
    const [agencies, categories, inviters] = await Promise.all([
        Agency.find({ id: agencyIds }),
        ParticipantCategory.find({ id: mine.map((m) => m.category_id).filter(Boolean).concat(0) }),
        User.find({ id: mine.filter((m) => m.status === 'invited').map((m) => m.created_by).concat(0) }),
    ]);
    const agencyById = Object.fromEntries(agencies.map((a) => [a.id, a]));
    const categoryName = Object.fromEntries(categories.map((c) => [c.id, c.name]));
    const inviterName = Object.fromEntries(inviters.map((u) => [u.id, fullName(u)]));
    const live = (m) => agencyById[m.agency_id]?.status === 'active';

    const invitationOf = async (m) => {
        const a = agencyById[m.agency_id];
        // the newest invite code of the agency for participants tells until when it can be accepted
        const codes = await Invitation.find({ agency_id: a.id }, { sort: { expires_at: -1 }, limit: 1 });
        const expires = codes[0] && new Date(codes[0].expires_at) > new Date() ? `Expires ${shortDate(codes[0].expires_at)}` : '';
        return {
            ...agencyOut(a, m, categoryName[m.category_id]),
            by: m.created_by !== userId && inviterName[m.created_by] ? `Invited by ${inviterName[m.created_by]}` : `Invited ${shortDate(m.joined_at)}`,
            invited: shortDate(m.joined_at),
            expires,
        };
    };

    return {
        user: {
            id: user.id, name: fullName({ first_name: user.first_name, last_name: user.last_name }), firstName: user.first_name, middleName: user.middle_name ?? '',
            lastName: user.last_name, email: user.email, contact: user.contact ?? '', mustResetPassword: !!user.must_reset_password,
        },
        profile: {
            sex: profile?.sex ?? '', birthDate: profile?.birth_date ? isoDate(profile.birth_date) : '', province: profile?.province ?? '',
            municipality: profile?.municipality ?? '', avatar: profile?.avatar_url ? `/api/mobile/avatar?v=${crypto.createHash('md5').update(profile.avatar_url).digest('hex').slice(0, 8)}` : null,
        },
        agencies: mine.filter((m) => m.status === 'active' && live(m)).map((m) => agencyOut(agencyById[m.agency_id], m, categoryName[m.category_id])),
        pendingAgencies: mine.filter((m) => m.status === 'pending' && live(m)).map((m) => agencyOut(agencyById[m.agency_id], m, categoryName[m.category_id])),
        invitations: await Promise.all(mine.filter((m) => m.status === 'invited' && live(m)).map(invitationOf)),
        revoked: mine.filter((m) => m.status === 'suspended' && agencyById[m.agency_id]).map((m) => ({
            id: String(m.agency_id), name: agencyById[m.agency_id].name, short: agencyById[m.agency_id].short_name,
            when: `Revoked ${shortDate(m.updated_at ?? m.joined_at)}`,
        })),
        notifications: notifications.map((n) => {
            const activity = /^\/activities\/(\d+)/.exec(n.link ?? '');
            return {
                id: String(n.id),
                agencyId: n.agency_id ? String(n.agency_id) : null,
                agencyShort: agencyById[n.agency_id]?.short_name ?? 'UniFyle',
                title: n.title,
                body: n.body,
                when: relativeTime(n.created_at),
                icon: iconOf(n),
                ...(activity && n.agency_id ? { link: { agencyId: String(n.agency_id), activityId: activity[1] } } : {}),
                ...(n.link === '/workspaces' ? { to: '/workspaces' } : {}),
                unread: !n.read_at,
            };
        }),
    };
}

/* ── one agency (organization page and Home tab) ─────────────────────── */

async function loadAgency(userId, agencyId) {
    const { agency, membership } = await memberAgency(userId, agencyId);
    const category = membership.category_id ? await ParticipantCategory.findById(membership.category_id) : null;
    const all = await Activity.find({ agency_id: agency.id }, { sort: { start_date: -1, id: -1 } });
    const mineIds = new Set((await Registration.find({ agency_id: agency.id, user_id: userId }, { select: 'activity_id' })).map((r) => r.activity_id));
    const rows = all.filter((a) => VISIBLE(a) && (a.is_public || mineIds.has(a.id)));
    const ctx = await activityContext(rows, userId);
    const [followers, following, reached] = await Promise.all([
        AgencyFollower.countDocuments({ agency_id: agency.id }),
        AgencyFollower.exists({ agency_id: agency.id, user_id: userId }),
        Registration.find({ agency_id: agency.id }, { select: 'user_id' }),
    ]);
    const contact = agency.contact ?? {};
    return {
        agency: {
            ...agencyOut(agency, membership, category?.name),
            type: AGENCY_TYPE_LABEL[agency.type] ?? 'Agency',
            handle: `@${agency.short_name.toLowerCase().replace(/[^a-z0-9]+/g, '')}`,
            description: agency.description ?? '',
            mission: agency.mission ?? '',
            vision: agency.vision ?? '',
            mandate: agency.mandate ?? '',
            values: Array.isArray(agency.values) ? agency.values : [],
            facts: [['Region', agency.region], ['Type', AGENCY_TYPE_LABEL[agency.type] ?? 'Agency'], ...(Array.isArray(contact.facts) ? contact.facts : [])],
            contact: {
                email: agency.contact_email ?? '', website: contact.website ?? '', phone: contact.phone ?? '',
                address: contact.address ?? '', hours: contact.hours ?? '',
            },
            membershipStatus: 'Active',
        },
        stats: { subscribers: followers, participantsReached: new Set(reached.map((r) => r.user_id)).size, activities: rows.length },
        subscribed: !!following,
        activities: rows.map((a) => activityOut(a, ctx)),
    };
}

/* ── certificates ────────────────────────────────────────────────────── */

async function certificateSettings(activity) {
    const rule = await CertificateRule.findOne({ activity_id: activity.id });
    const saved = activity.details?.certificates ?? {};
    return {
        mode: saved.mode === 'manual' ? 'manual' : 'auto',
        autoRelease: saved.autoRelease ?? true,
        minAttendance: rule ? Number(rule.min_attendance_pct) : 80,
        feedback: rule ? !!rule.require_feedback : true,
        reentry: rule ? !!rule.require_reentry_plan : true,
        output: rule ? !!rule.require_output : true,
    };
}

const formDatesOf = (activity, questions) => [...new Set([
    ...(activity.details?.feedbackForms ?? []), ...questions.filter((q) => !q.archived).map((q) => isoDate(q.form_date)).filter(Boolean),
])];

/**
 * The participant's certificate in one activity: the rules, how far they are, and the certificate once released.
 * Same eligibility as the console (activityWorkspaceController.certificateRows), and the activity must be over.
 * With automatic release on, an eligible participant gets theirs right away.
 */
async function certificateOf({ activity, agency, user, sessions, attendance, feedbacks, plan, outputs, questions }) {
    const now = Date.now();
    const settings = await certificateSettings(activity);
    const held = sessions.filter((s) => now >= at(isoDate(s.session_date), hhmm(s.start_time)).getTime());
    const over = sessions.length > 0 && sessions.every((s) => now > at(isoDate(s.session_date), hhmm(s.end_time)).getTime());
    const heldIds = new Set(held.map((s) => s.id));
    const attended = new Set(attendance.filter((a) => a.direction === 'in' && heldIds.has(a.session_id)).map((a) => a.session_id));
    const formDates = formDatesOf(activity, questions);
    const ratable = new Set(held.filter((s) => formDates.includes(isoDate(s.session_date))).map((s) => s.id));
    const rated = new Set(feedbacks.map((f) => f.session_id));
    const { checkedIn, due, done: feedbackDone } = feedbackProgress({ sessions, records: attendance, ratable, rated });
    const feedbackNote = due.length
        ? `${due.filter((id) => rated.has(id)).length} of ${due.length} completed sessions rated`
        : checkedIn.length ? 'Check out of a session to rate it' : undefined;
    const reentryDone = plan?.status === 'submitted';
    const pct = held.length ? Math.round((attended.size / held.length) * 100) : 0;

    const requirements = [{ key: 'attendance', label: `Attendance of at least ${settings.minAttendance}%`, ok: held.length > 0 && pct >= settings.minAttendance, note: held.length ? `${pct}% so far` : 'No sessions held yet' }];
    if (settings.feedback) requirements.push({ key: 'feedback', label: 'Session feedback', ok: feedbackDone, note: feedbackNote });
    if (settings.reentry) requirements.push({ key: 'reentry', label: 'Reentry plan', ok: reentryDone, note: reentryDone ? 'Submitted' : undefined });
    if (settings.output) requirements.push({ key: 'output', label: 'Output submission', ok: outputs.length > 0, note: outputs.length ? `${outputs.length} submitted` : undefined });

    const eligible = over && requirements.every((r) => r.ok);
    let cert = await Certificate.findOne({ activity_id: activity.id, user_id: user.id });
    if (eligible && settings.mode === 'auto' && settings.autoRelease && cert?.status !== 'released' && cert?.status !== 'revoked') {
        cert = await releaseCertificate(activity, agency, user.id, cert);
    }
    const released = cert?.status === 'released';
    return {
        state: released ? 'Released' : eligible ? 'Eligible' : 'Not eligible',
        pct,
        over,
        release: settings.mode === 'auto' && settings.autoRelease ? 'Automatic' : 'Manual',
        requirements,
        info: released ? {
            number: cert.certificate_no,
            participant: fullName(user),
            agencyName: agency.name,
            agencyShort: agency.short_name,
            releasedOn: longDate(cert.released_at ?? new Date()),
            ...(cert.file_ref ? { file: fileOf('certificate', cert, cert.file_name ?? 'certificate.pdf') } : {}),
        } : null,
    };
}

async function releaseCertificate(activity, agency, userId, existing) {
    const now = new Date();
    const cert = existing
        ? await Certificate.findByIdAndUpdate(existing.id, { status: 'released', released_at: now })
        : await Certificate.create({
            agency_id: agency.id, activity_id: activity.id, user_id: userId,
            certificate_no: `${agency.short_name}-${activity.id}-${String(userId).padStart(4, '0')}`, status: 'released', released_at: now,
        });
    await Notification.create({
        agency_id: agency.id, user_id: userId, title: 'Certificate released',
        body: `Your certificate for ${activity.title} is ready in the UniFyle app.`, link: `/activities/${activity.id}`,
    });
    return cert;
}

/** Everything about the participant's own work in one activity (used by the activity page and the lists). */
async function myRecords(activity, userId) {
    const sessions = await Session.find({ activity_id: activity.id }, { sort: { session_date: 1, start_time: 1, id: 1 } });
    const ids = sessions.map((s) => s.id).concat(0);
    const [attendance, feedbacks, plan, outputs, questions] = await Promise.all([
        Attendance.find({ session_id: ids, user_id: userId }),
        Feedback.find({ session_id: ids, user_id: userId }),
        ReentryPlan.findOne({ activity_id: activity.id, user_id: userId }),
        OutputSubmission.find({ activity_id: activity.id, user_id: userId }, { sort: { submitted_at: -1, id: -1 } }),
        FeedbackQuestion.find({ activity_id: activity.id }, { sort: { form_date: 1, sort_order: 1, id: 1 } }),
    ]);
    return { sessions, attendance, feedbacks, plan, outputs, questions };
}

/* ── one activity ────────────────────────────────────────────────────── */

function sessionsOut(sessions, days, materialCount, now = Date.now()) {
    const dayOf = Object.fromEntries(days.map((d) => [d.date, d.n]));
    let n = 0;
    let nextMarked = false;
    return sessions.map((s) => {
        const date = isoDate(s.session_date);
        const start = at(date, hhmm(s.start_time)).getTime();
        const end = at(date, hhmm(s.end_time)).getTime();
        if (s.session_type === 'session') n += 1;
        let status = 'Scheduled';
        if (now > end) status = 'Completed';
        else if (now >= start) status = 'In progress';
        else if (!nextMarked) { status = 'Up next'; nextMarked = true; }
        if (status === 'In progress') nextMarked = true;
        return {
            id: String(s.id),
            day: dayOf[date] ?? 0,
            isoDate: date,
            time: to12(s.start_time).replace(/ (AM|PM)$/, ''),
            period: s.period,
            kind: SESSION_KIND[s.session_type] ?? `Session ${n}`,
            title: s.title,
            speaker: s.speaker ?? '',
            status,
            files: materialCount[s.id] ?? 0,
            date: longDate(date),
            range: `${to12(s.start_time)} – ${to12(s.end_time)}`,
            venue: s.room ?? '',
            about: s.description ?? '',
            shortCode: s.short_code,
            opens: clock(s.opens_at),
            closes: clock(s.closes_at),
            checkInOpen: now >= new Date(s.opens_at).getTime() && now <= new Date(s.closes_at).getTime(),
            feedbackOpen: !!s.feedback_opens_at && now >= new Date(s.feedback_opens_at).getTime(),
        };
    });
}

function attendanceOut(days, sessions, records, now = Date.now()) {
    const sessionsOfDay = byKey(sessions.map((s) => ({ ...s, date: isoDate(s.session_date) })), 'date');
    const dayOfSession = {};
    const periodOfSession = {};
    const out = days.map((d) => {
        const list = sessionsOfDay[d.date] ?? [];
        for (const s of list) { dayOfSession[s.id] = d.n; periodOfSession[s.id] = s.period; }
        const rows = [];
        for (const p of POINTS) {
            const inPeriod = list.filter((s) => s.period === p.period);
            if (!inPeriod.length) continue;
            const ids = new Set(inPeriod.map((s) => s.id));
            const hits = records.filter((r) => ids.has(r.session_id) && r.direction === p.direction)
                .sort((a, b) => new Date(a.device_created_at) - new Date(b.device_created_at));
            const hit = p.direction === 'in' ? hits[0] : hits[hits.length - 1];
            const opens = Math.min(...inPeriod.map((s) => new Date(s.opens_at).getTime()));
            const closes = Math.max(...inPeriod.map((s) => new Date(s.closes_at).getTime()));
            let status;
            let note;
            if (hit) {
                status = p.direction === 'in' ? 'Checked in' : 'Checked out';
                note = `${clock(hit.device_created_at)} · ${hit.sync_status === 'synced' ? 'Synced' : 'Saved'}`;
            } else if (now < opens) {
                status = 'Not yet open';
                note = d.date === today() ? `Window: ${clock(opens)} – ${clock(closes)}` : `Opens ${monthDay(d.date)}, ${clock(opens)}`;
            } else {
                status = 'Not checked in';
                note = now > closes ? 'Window closed' : `Window: ${clock(opens)} – ${clock(closes)}`;
            }
            rows.push({ key: p.key, name: p.name, status, note });
        }
        return { n: d.n, label: `Day ${d.n} · ${monthDay(d.date)}`, today: d.date === today(), rows };
    }).filter((d) => d.rows.length);
    const all = out.flatMap((d) => d.rows);
    const history = [...records].sort((a, b) => new Date(b.device_created_at) - new Date(a.device_created_at)).map((r) => ({
        id: String(r.id),
        title: `Day ${dayOfSession[r.session_id] ?? '?'} · ${periodOfSession[r.session_id] === 'PM' ? 'Afternoon' : 'Morning'} check-${r.direction}`,
        when: `${monthDay(isoDate(r.device_created_at))} · ${clock(r.device_created_at)}`,
        synced: r.sync_status === 'synced',
        method: r.method,
    }));
    return { days: out, done: all.filter((r) => r.status === 'Checked in' || r.status === 'Checked out').length, total: all.length, history };
}

const questionOut = (q) => ({
    id: String(q.id), text: q.text, type: q.qtype, required: !!q.required,
    options: Array.isArray(q.options) ? q.options : [], criterion: q.criterion ?? null,
});

async function loadActivity(userId, activityId) {
    const { activity, agency, registration } = await openActivity(userId, activityId);
    const user = await User.findById(userId);
    const days = daysOf(activity);
    const now = Date.now();
    const mine = registration ? await myRecords(activity, userId) : {
        sessions: await Session.find({ activity_id: activity.id }, { sort: { session_date: 1, start_time: 1, id: 1 } }),
        attendance: [], feedbacks: [], plan: null, outputs: [], questions: [],
    };
    const { sessions } = mine;
    const [materials, objectives, outcomes, partners, staffing, funding, groups] = await Promise.all([
        Material.find({ activity_id: activity.id }, { sort: { uploaded_at: 1, id: 1 } }),
        ActivityObjective.find({ activity_id: activity.id }, { sort: { sort_order: 1, id: 1 } }),
        ActivityOutcome.find({ activity_id: activity.id }, { sort: { sort_order: 1, id: 1 } }),
        ActivityPartner.find({ activity_id: activity.id }, { sort: { id: 1 } }),
        Staffing.find({ activity_id: activity.id }),
        activity.funding_source_id ? FundingSource.findById(activity.funding_source_id) : null,
        MessageGroup.find({ activity_id: activity.id, scope: 'activity', archived: false }),
    ]);
    const ctx = await activityContext([activity], userId);
    const card = activityOut(activity, ctx);

    /* sessions */
    const materialCount = {};
    for (const m of materials) if (m.session_id) materialCount[m.session_id] = (materialCount[m.session_id] ?? 0) + 1;
    const sessionList = sessionsOut(sessions, days, materialCount, now);
    const byDay = byKey(sessionList, 'day');
    const dayList = days.map((d) => ({ n: d.n, date: d.date, label: `Day ${d.n} · ${monthDay(d.date)}`, today: d.date === today(), sessions: byDay[d.n] ?? [] }));
    const next = sessionList.find((s) => s.status === 'In progress') ?? sessionList.find((s) => s.status === 'Up next') ?? null;

    /* overview */
    const partnerRows = partners.length ? await PartnerAgency.find({ id: partners.map((p) => p.partner_id) }) : [];
    const partnerName = Object.fromEntries(partnerRows.map((p) => [p.id, p.name]));
    const staffUsers = staffing.length ? await User.find({ id: [...new Set(staffing.map((s) => s.user_id))] }) : [];
    const staffName = Object.fromEntries(staffUsers.map((u) => [u.id, fullName(u)]));
    const people = [];
    const seen = new Set();
    const addPerson = (name, role) => {
        const key = name.toLowerCase().replace(/^(dr|engr|mr|ms|mrs|dir)\.?\s+/, '');
        if (!name || seen.has(key)) return;
        seen.add(key);
        people.push({ initials: initials(name), name, role });
    };
    for (const s of sessions) addPerson(s.speaker ?? '', 'Resource person');
    for (const s of staffing.filter((x) => x.status !== 'Declined' && x.activity_role !== 'Resource person')) addPerson(staffName[s.user_id] ?? '', s.activity_role ?? 'Staff');
    const extra = activity.details ?? {};
    const starts = sessions.map((s) => hhmm(s.start_time)).sort();
    const ends = sessions.map((s) => hhmm(s.end_time)).sort();
    const rooms = [...new Set(sessions.map((s) => s.room).filter(Boolean))];
    const doneSessions = sessionList.filter((s) => s.status === 'Completed').length;
    const dayNow = days.findIndex((d) => d.date === today()) + 1;
    const status = card.status;
    const overview = {
        about: activity.description ?? '',
        funding: funding?.name ?? '',
        lead: extra.lead ?? '',
        audience: activity.audience ?? 'participants',
        topics: extra.topics ?? activity.topic ?? '',
        documentation: extra.documentation ?? '',
        programFlow: extra.programFlow?.file ? { file: extra.programFlow.file, size: extra.programFlow.size ?? '' } : null,
        schedule: {
            dates: card.dates,
            time: starts.length ? `${to12(starts[0])} – ${to12(ends[ends.length - 1])} · ${days.length} day${days.length === 1 ? '' : 's'}` : `${days.length} day${days.length === 1 ? '' : 's'}`,
            venue: activity.venue,
            rooms: listText(rooms),
        },
        hosts: partners.map((p) => ({ name: partnerName[p.partner_id] ?? 'Partner', role: PARTNER_ROLE_LABEL[p.role] ?? 'Collaborating', note: p.notes ?? '' })),
        objectives: objectives.map((o) => o.text),
        outcomes: outcomes.map((o) => o.text),
        people,
        progress: status === 'Completed'
            ? { day: 'Completed', pct: 100, note: 'All sessions completed' }
            : status === 'Upcoming'
                ? { day: 'Not started', pct: 0, note: card.progress }
                : {
                    day: dayNow ? `Day ${dayNow} of ${days.length}` : 'In progress',
                    pct: sessionList.length ? Math.round((doneSessions / sessionList.length) * 100) : 0,
                    note: `${doneSessions} of ${sessionList.length} sessions completed${registration ? ' · Registration confirmed' : ''}`,
                },
    };

    /* materials, grouped by session */
    const sessionById = Object.fromEntries(sessionList.map((s) => [s.id, s]));
    const groupsOf = [];
    const groupIndex = {};
    const materialOut = (m) => {
        const [type, badge] = MATERIAL_TYPE[m.kind] ?? ['Handout', 'HND'];
        const s = sessionById[String(m.session_id)];
        return {
            id: String(m.id),
            badge,
            type,
            title: m.title.replace(/\.[a-z0-9]{2,4}$/i, ''),
            meta: m.kind === 'link' ? 'Link · External link' : `${type}${m.size_bytes ? ` · ${formatSize(m.size_bytes)}` : ''}`,
            by: s ? `${s.kind} · ${s.speaker}` : `General reference · ${agency.name}`,
            uploaded: `Uploaded ${shortDate(m.uploaded_at)}`,
            primary: m.kind === 'link' ? 'Open' : m.kind === 'ppt' ? 'View slides' : 'View',
            ...(m.kind === 'link' ? { link: m.url } : fileOf('material', m, m.file_name ?? m.title)),
        };
    };
    for (const s of sessionList) {
        const items = materials.filter((m) => String(m.session_id) === s.id);
        if (items.length) { groupIndex[s.id] = groupsOf.length; groupsOf.push({ title: `${s.kind} · ${s.title}`, items: items.map(materialOut) }); }
    }
    const general = materials.filter((m) => !m.session_id || !sessionById[String(m.session_id)]);
    if (general.length) groupsOf.push({ title: 'General references', items: general.map(materialOut) });

    /* updates: announcements of the staff in the activity's group */
    let updates = [];
    if (groups.length && registration) {
        const roleIds = await participantRoleIds();
        const messages = await Message.find({ group_id: groups.map((g) => g.id), removed: false }, { sort: { sent_at: -1, id: -1 }, limit: 50 });
        const senders = messages.length ? await User.find({ id: [...new Set(messages.map((m) => m.sender_id))] }) : [];
        const senderName = Object.fromEntries(senders.map((u) => [u.id, fullName(u)]));
        const memberships = messages.length ? await AgencyMembership.find({ agency_id: agency.id, user_id: [...new Set(messages.map((m) => m.sender_id))] }) : [];
        const staff = new Set(memberships.filter((m) => !roleIds.includes(m.role_id)).map((m) => m.user_id));
        updates = messages.filter((m) => staff.has(m.sender_id)).map((m) => {
            const [first, ...rest] = m.body.split('\n');
            const hasTitle = rest.join('').trim() && first.length <= 80;
            return {
                id: String(m.id), title: hasTitle ? first.trim() : 'Announcement', body: hasTitle ? rest.join('\n').trim() : m.body,
                when: relativeTime(m.sent_at), from: senderName[m.sender_id] ?? 'Activity staff',
            };
        });
    }

    const info = extra.participantInfo ?? {};
    const result = {
        activity: card,
        agency: { id: String(agency.id), name: agency.name, short: agency.short_name },
        registered: !!registration,
        overview,
        days: dayList,
        next,
        materials: groupsOf,
        info: {
            bring: Array.isArray(info.bring) ? info.bring : [],
            contact: { role: info.contact?.role ?? 'Activity coordinator', email: info.contact?.email ?? agency.contact_email ?? '', note: info.contact?.note ?? '' },
            directions: { address: activity.venue, tip: info.directions?.tip ?? '' },
        },
        updates,
        attendance: null,
        feedback: null,
        reentry: null,
        outputs: [],
        certificate: null,
    };
    if (!registration) return result;

    /* the participant's own records */
    result.attendance = attendanceOut(days, sessions, mine.attendance, now);
    const attended = new Set(mine.attendance.filter((a) => a.direction === 'in').map((a) => String(a.session_id)));
    const completed = new Set([...completedSessionIds(sessions, mine.attendance)].map(String));
    const checkOutOver = new Set(sessions.filter((s) => now > new Date(s.closes_at).getTime()).map((s) => String(s.id)));
    const rated = new Set(mine.feedbacks.map((f) => String(f.session_id)));
    const live = mine.questions.filter((q) => !q.archived);
    const formDates = formDatesOf(activity, mine.questions);
    result.feedback = {
        forms: formDates.filter((d) => days.some((x) => x.date === d)).sort().map((date) => ({
            day: days.find((x) => x.date === date).n, date, questions: live.filter((q) => isoDate(q.form_date) === date).map(questionOut),
        })),
        sessions: sessionList.filter((s) => formDates.includes(s.isoDate)).map((s) => {
            let state = 'open';
            let note = 'Ready to rate';
            if (rated.has(s.id)) { state = 'submitted'; note = 'Feedback submitted'; }
            else if (!s.feedbackOpen) { state = 'locked'; note = `Opens when the session ends (${s.range.split(' – ')[1]})`; }
            else if (!attended.has(s.id)) { state = 'not-attended'; note = 'Check in to this session to rate it'; }
            else if (!completed.has(s.id)) {
                state = 'not-attended';
                note = checkOutOver.has(s.id) ? 'Incomplete: no check-out was recorded. Ask the organizer if this is wrong.' : 'Check out of this session to rate it';
            }
            return { id: s.id, title: s.title, kind: s.kind, day: s.day, period: s.period, date: s.date, state, note };
        }),
    };
    const plan = mine.plan;
    result.reentry = plan ? {
        status: plan.status,
        values: { summary: plan.summary, timeline: plan.timeline ?? '', details: plan.details, expected: plan.expected_result ?? '', support: plan.support_needed ?? '' },
        document: plan.file_ref ? { name: plan.file_name ?? 'Reentry plan', size: plan.size_bytes ? formatSize(plan.size_bytes) : '', ...fileOf('reentry', plan, plan.file_name) } : null,
        submitted: plan.submitted_at ? shortDate(plan.submitted_at) : '',
    } : { status: 'none', values: {}, document: null, submitted: '' };
    const sessionTitle = Object.fromEntries(sessions.map((s) => [s.id, s.title]));
    result.outputs = mine.outputs.map((o) => ({
        id: String(o.id), title: o.title, kind: OUTPUT_LABEL[o.kind] ?? 'File', fileName: o.file_name ?? o.title, size: formatSize(o.size_bytes),
        submitted: shortDate(o.submitted_at), session: o.session_id ? sessionTitle[o.session_id] ?? '' : '', ...fileOf('output', o, o.file_name ?? o.title),
    }));
    result.certificate = await certificateOf({ activity, agency, user, ...mine });
    return result;
}

/** Feedback, reentry, outputs and certificate per registered activity (Plans and Certificates pages). */
async function loadSubmissions(userId, agencyId) {
    const roleIds = await participantRoleIds();
    const memberships = (await AgencyMembership.find({ user_id: userId, status: 'active' })).filter((m) => roleIds.includes(m.role_id));
    const agencyIds = memberships.map((m) => m.agency_id).filter((id) => !agencyId || id === Number(agencyId));
    if (!agencyIds.length) return { items: [] };
    const regs = await Registration.find({ user_id: userId, agency_id: agencyIds });
    const activities = regs.length ? (await Activity.find({ id: regs.map((r) => r.activity_id) })).filter(VISIBLE) : [];
    const agencies = Object.fromEntries((await Agency.find({ id: agencyIds })).map((a) => [a.id, a]));
    const user = await User.findById(userId);
    const ctx = await activityContext(activities, userId);
    const items = [];
    for (const activity of activities.sort((a, b) => isoDate(b.start_date).localeCompare(isoDate(a.start_date)))) {
        const mine = await myRecords(activity, userId);
        const certificate = await certificateOf({ activity, agency: agencies[activity.agency_id], user, ...mine });
        items.push({
            activity: activityOut(activity, ctx),
            agency: { id: String(activity.agency_id), name: agencies[activity.agency_id].name, short: agencies[activity.agency_id].short_name },
            reentry: mine.plan ? { status: mine.plan.status, summary: mine.plan.summary, timeline: mine.plan.timeline ?? '', submitted: mine.plan.submitted_at ? shortDate(mine.plan.submitted_at) : '' } : { status: 'none' },
            outputs: mine.outputs.length,
            feedback: mine.feedbacks.length,
            certificate,
        });
    }
    return { items };
}

/* ── handlers ────────────────────────────────────────────────────────── */

const run = (fn, status = HTTP_STATUS.OK) => async (request, response, next) => {
    try {
        response.status(status).json(await fn(request.user.id, request.body || {}, request.params, request));
    } catch (error) {
        next(error);
    }
};

async function categoryIdOf(agencyId, name) {
    if (!name) return null;
    const rows = await ParticipantCategory.find({ agency_id: agencyId, archived: false });
    return rows.find((c) => c.name.toLowerCase() === String(name).trim().toLowerCase())?.id ?? null;
}

async function notifyAdmins(agencyId, title, body, link) {
    const admin = await AgencyRole.findOne({ agency_id: agencyId, name: ADMIN_ROLE });
    if (!admin) return;
    const admins = await AgencyMembership.find({ agency_id: agencyId, role_id: admin.id, status: 'active' });
    if (admins.length) await Notification.insertMany(admins.map((m) => ({ agency_id: agencyId, user_id: m.user_id, title, body, link, created_at: new Date() })));
}

/** Adds the participant to the activity's message groups (the console adds registered people when a group is made). */
async function joinActivityGroups(activity, userId) {
    const groups = await MessageGroup.find({ activity_id: activity.id, scope: 'activity', archived: false });
    for (const g of groups) {
        if (!(await GroupMember.exists({ group_id: g.id, user_id: userId }))) {
            await GroupMember.create({ agency_id: activity.agency_id, group_id: g.id, user_id: userId, muted: false, is_admin: false, silenced: false, joined_at: new Date() });
        }
    }
}

function profileFields(b) {
    const out = {};
    if (b.sex !== undefined) out.sex = text(b.sex, { max: 16, label: 'Sex' }) || null;
    if (b.birthDate !== undefined) {
        const v = String(b.birthDate ?? '');
        if (v && (!DATE_PATTERN.test(v) || Number.isNaN(Date.parse(v)) || v > today())) throw bad('Enter a valid date of birth.');
        out.birth_date = v || null;
    }
    if (b.province !== undefined) out.province = text(b.province, { max: 100, label: 'Province' }) || null;
    if (b.municipality !== undefined) out.municipality = text(b.municipality, { max: 100, label: 'Municipality' }) || null;
    return out;
}

const MobileController = {

    /**
     * POST /register { firstName, middleName, lastName, email, password, contact, sex, birthDate, province, municipality }
     * Creates the account and signs in (same answer as POST /api/users/login with client 'mobile').
     * Someone the agency invited by email already has a placeholder account: registering claims it.
     */
    register: async (request, response, next) => {
        try {
            const b = request.body || {};
            const email = text(b.email, { required: true, label: 'Email' }).toLowerCase();
            if (!EMAIL_PATTERN.test(email)) throw bad('Enter a valid email address.');
            const password = String(b.password ?? '');
            if (password.length < 8) throw bad('Use at least 8 characters for your password.');
            const names = {
                first_name: text(b.firstName, { max: 100, required: true, label: 'First name' }),
                middle_name: text(b.middleName, { max: 100, label: 'Middle name' }) || null,
                last_name: text(b.lastName, { max: 100, required: true, label: 'Last name' }),
                contact: text(b.contact, { max: 100, label: 'Mobile number' }) || null,
            };
            const profile = profileFields(b);
            const existing = await User.findByEmail(email);
            let user;
            if (existing) {
                // a person invited from the console has a placeholder account that has never been signed in to
                const placeholder = existing.must_reset_password && existing.first_name === 'Invited' && !existing.last_sign_in_at && !existing.is_super_admin;
                if (!placeholder) throw new AppError('An account with this email already exists. Sign in instead.', HTTP_STATUS.CONFLICT);
                user = await User.findByIdAndUpdate(existing.id, { ...names, password: await bcrypt.hash(password, SALT), must_reset_password: false, status: 'active' });
            } else {
                user = await User.create({ email, password: await bcrypt.hash(password, SALT), ...names, status: 'active', is_super_admin: false, must_reset_password: false });
            }
            const current = await ParticipantProfile.findOne({ user_id: user.id });
            if (current) await ParticipantProfile.findByIdAndUpdate(user.id, { ...profile, onboarded_at: current.onboarded_at ?? new Date() });
            else await ParticipantProfile.create({ user_id: user.id, ...profile, onboarded_at: new Date() });

            await User.recordSignIn(user.id);
            const session = await UserController.openSession(user, 'mobile', request);
            const { password: _hidden, ...safeUser } = user;
            response.status(HTTP_STATUS.CREATED).json({ message: 'Account created', user: safeUser, ...(await UserController.issueMobileTokens(user, session)) });
        } catch (error) {
            next(error);
        }
    },

    getState: run((userId) => loadState(userId)),

    // PUT /profile { firstName, middleName, lastName, contact, sex, birthDate, province, municipality }
    updateProfile: run(async (userId, b) => {
        const update = {};
        if (b.firstName !== undefined) update.first_name = text(b.firstName, { max: 100, required: true, label: 'First name' });
        if (b.middleName !== undefined) update.middle_name = text(b.middleName, { max: 100, label: 'Middle name' }) || null;
        if (b.lastName !== undefined) update.last_name = text(b.lastName, { max: 100, required: true, label: 'Last name' });
        if (b.contact !== undefined) update.contact = text(b.contact, { max: 100, label: 'Mobile number' }) || null;
        if (Object.keys(update).length) await User.findByIdAndUpdate(userId, update);
        const fields = profileFields(b);
        if (await ParticipantProfile.exists({ user_id: userId })) {
            if (Object.keys(fields).length) await ParticipantProfile.findByIdAndUpdate(userId, fields);
        } else await ParticipantProfile.create({ user_id: userId, ...fields, onboarded_at: new Date() });
        return loadState(userId);
    }),

    // PUT /avatar { file: { name, data } }  or  { remove: true }
    setAvatar: run(async (userId, b) => {
        const profile = await ParticipantProfile.findOne({ user_id: userId });
        const file = b.remove ? null : await saveUpload(b.file, { folder: 'avatars', allowed: ['jpg', 'jpeg', 'png', 'webp'], maxBytes: 5 * 1048576, label: 'Profile photo' });
        if (profile) await ParticipantProfile.findByIdAndUpdate(userId, { avatar_url: file?.file_ref ?? null });
        else await ParticipantProfile.create({ user_id: userId, avatar_url: file?.file_ref ?? null, onboarded_at: new Date() });
        if (profile?.avatar_url) await removeUpload(profile.avatar_url);
        return loadState(userId);
    }),

    // GET /avatar  - the participant's own profile photo
    getAvatar: async (request, response, next) => {
        try {
            const profile = await ParticipantProfile.findOne({ user_id: request.user.id });
            if (!profile?.avatar_url) throw notFound('Photo');
            await sendUpload(response, profile.avatar_url, profile.avatar_url.split('/').pop(), { inline: true });
        } catch (error) {
            next(error);
        }
    },

    /**
     * POST /join { code, category }  - joins an organization with its invite code.
     * When the code has no preset category and none was chosen, answers 400 with details.needsCategory and the choices.
     */
    join: run(async (userId, b) => {
        const code = text(b.code, { max: 64, required: true, label: 'Invitation code' }).toUpperCase();
        const invite = (await Invitation.findOne({ code })) ?? (await Invitation.find({})).find((i) => i.code.toUpperCase() === code);
        if (!invite) throw new AppError('That code is not valid. Check it and try again.', HTTP_STATUS.NOT_FOUND);
        const agency = await Agency.findById(invite.agency_id);
        if (!agency || agency.status !== 'active') throw bad('This organization is not accepting members right now.');
        if (new Date(invite.expires_at) < new Date()) throw bad('This invitation code has expired. Ask your organization for a new one.');
        const used = await InvitationRedemption.countDocuments({ invitation_id: invite.id });
        const redeemed = await InvitationRedemption.exists({ invitation_id: invite.id, user_id: userId });
        if (!redeemed && used >= invite.max_uses) throw bad('This invitation code has reached its limit. Ask your organization for a new one.');

        const existing = await AgencyMembership.findOne({ agency_id: agency.id, user_id: userId });
        if (existing?.status === 'active') throw new AppError(`You are already a member of ${agency.name}.`, HTTP_STATUS.CONFLICT);
        if (existing?.status === 'suspended') throw new AppError(`${agency.name} removed your access. Contact them to be added again.`, HTTP_STATUS.FORBIDDEN);

        let categoryId = invite.category_id ?? null;
        if (!categoryId) {
            categoryId = await categoryIdOf(agency.id, b.category);
            if (!categoryId) {
                const choices = (await ParticipantCategory.find({ agency_id: agency.id, archived: false }, { sort: { id: 1 } })).map((c) => c.name);
                throw bad('Choose your participant category.', { needsCategory: true, categories: choices, agency: { name: agency.name, short: agency.short_name } });
            }
        }
        const role = invite.role_id ? await AgencyRole.findById(invite.role_id) : await AgencyRole.findOne({ agency_id: agency.id, name: PARTICIPANT_ROLE });
        if (!role || role.name !== PARTICIPANT_ROLE) throw bad('This code is for agency staff. Staff sign in on the web console.');
        if (existing) {
            await AgencyMembership.findByIdAndUpdate(existing.id, { status: 'active', category_id: categoryId, role_id: role.id, affiliation: existing.affiliation ?? invite.affiliation ?? null, updated_by: userId });
        } else {
            await AgencyMembership.create({
                agency_id: agency.id, user_id: userId, role_id: role.id, category_id: categoryId, affiliation: invite.affiliation ?? null,
                status: 'active', joined_at: new Date(), created_by: userId,
            });
        }
        if (!redeemed) await InvitationRedemption.create({ invitation_id: invite.id, user_id: userId, redeemed_at: new Date() });
        const user = await User.findById(userId);
        await notifyAdmins(agency.id, 'New participant', `${fullName(user)} joined with the code ${invite.code}.`, '/participants');
        const state = await loadState(userId);
        return { agency: state.agencies.find((a) => a.id === String(agency.id)), state };
    }),

    // POST /invitations/:agencyId/accept | /decline
    answerInvitation: (accept) => run(async (userId, b, p) => {
        const agencyId = toId(p.agencyId, 'Invitation');
        const m = await membershipIn(userId, agencyId);
        if (!m || m.status !== 'invited') throw notFound('Invitation');
        const agency = await Agency.findById(agencyId);
        const user = await User.findById(userId);
        if (accept) {
            await AgencyMembership.findByIdAndUpdate(m.id, { status: 'active', joined_at: new Date(), updated_by: userId });
            await notifyAdmins(agencyId, 'Invitation accepted', `${fullName(user)} accepted the invitation to ${agency.short_name}.`, '/participants');
        } else {
            await AgencyMembership.findByIdAndDelete(m.id);
            await notifyAdmins(agencyId, 'Invitation declined', `${fullName(user)} declined the invitation to ${agency.short_name}.`, '/participants');
        }
        // the notification about the invitation is answered now: say so, instead of still asking to accept or decline
        await Notification.updateMany({ user_id: userId, agency_id: agencyId, link: '/workspaces', title: `Invitation from ${agency.short_name}` }, {
            title: accept ? `You joined ${agency.short_name}` : `Invitation from ${agency.short_name} declined`,
            body: accept ? `You accepted the invitation to ${agency.name}.` : `You declined the invitation to ${agency.name}.`,
            read_at: new Date(),
        });
        return loadState(userId);
    }),

    // DELETE /agencies/:agencyId  - leave an organization
    leave: run(async (userId, b, p) => {
        const { membership } = await memberAgency(userId, p.agencyId);
        await AgencyMembership.findByIdAndDelete(membership.id);
        return loadState(userId);
    }),

    getAgency: run((userId, b, p) => loadAgency(userId, p.agencyId)),

    // POST /agencies/:agencyId/follow, DELETE /agencies/:agencyId/follow
    follow: (on) => run(async (userId, b, p) => {
        const { agency } = await memberAgency(userId, p.agencyId);
        const row = await AgencyFollower.findOne({ agency_id: agency.id, user_id: userId });
        if (on && !row) await AgencyFollower.create({ agency_id: agency.id, user_id: userId, followed_at: new Date() });
        if (!on && row) await AgencyFollower.findByIdAndDelete(row.id);
        return loadAgency(userId, agency.id);
    }),

    /** POST /activities/register { code, activityId? }  - registers with the activity code from the organization. */
    registerActivity: run(async (userId, b) => {
        const code = text(b.code, { max: 32, required: true, label: 'Activity code' }).toUpperCase();
        const activity = (await Activity.find({ join_code: code }))[0] ?? (await Activity.find({})).find((a) => a.join_code.toUpperCase() === code);
        if (!activity || !VISIBLE(activity)) throw new AppError('That activity code is not valid. Check it with the organization.', HTTP_STATUS.NOT_FOUND);
        if (b.activityId && String(b.activityId) !== String(activity.id)) throw bad('This code is for a different activity.');
        const { agency } = await memberAgency(userId, activity.agency_id).catch(() => {
            throw new AppError('This activity belongs to an organization you have not joined. Join it first with its invitation code.', HTTP_STATUS.FORBIDDEN);
        });
        if (effectiveStatus(activity) === 'completed') throw bad('This activity has already ended.');
        if (await Registration.exists({ activity_id: activity.id, user_id: userId })) throw new AppError('You are already registered for this activity.', HTTP_STATUS.CONFLICT);
        if (activity.max_participants && (await Registration.countDocuments({ activity_id: activity.id })) >= activity.max_participants) {
            throw new AppError('This activity is full. Ask the organization about the next run.', HTTP_STATUS.CONFLICT);
        }
        await Registration.create({ agency_id: agency.id, activity_id: activity.id, user_id: userId, status: 'registered', registered_at: new Date() });
        await joinActivityGroups(activity, userId);
        const user = await User.findById(userId);
        await notifyAdmins(agency.id, 'New registration', `${fullName(user)} registered for ${activity.title}.`, `/activities/${activity.id}`);
        const ctx = await activityContext([activity], userId);
        return { activity: activityOut(activity, ctx) };
    }, HTTP_STATUS.CREATED),

    getActivity: run((userId, b, p) => loadActivity(userId, p.id)),

    getSubmissions: run((userId, b, p, request) => loadSubmissions(userId, request.query.agencyId ? toId(request.query.agencyId, 'Organization') : null)),

    /**
     * POST /attendance { qr } or { code, direction? }, plus clientId and deviceCreatedAt (ISO, when it was scanned).
     * QR codes hold "<session qr_token>-in" or "-out" (the console's QR check-in). A typed code is the session's short code.
     * A check-in saved offline is accepted later if it was scanned while the window was open, and if it reaches the
     * server within OFFLINE_CHECKIN_HOURS. The scan time comes from the phone, so without that limit a made-up
     * request could claim any past time; the limit keeps that to recent sessions, and both times are stored
     * (device_created_at, server_received_at) so staff can see a check-in that was sent late.
     */
    checkIn: run(async (userId, b) => {
        const clientId = text(b.clientId, { max: 64 }) || crypto.randomUUID();
        const done = await Attendance.findOne({ client_id: clientId });
        if (done) {
            if (done.user_id !== userId) throw bad('This check-in was already used.');
            return { ok: true, duplicate: true, message: 'Already saved.' };
        }
        const received = new Date();
        let when = b.deviceCreatedAt ? new Date(b.deviceCreatedAt) : received;
        if (Number.isNaN(when.getTime()) || when.getTime() > received.getTime() + 5 * 60000) when = received;
        if (received.getTime() - when.getTime() > OFFLINE_CHECKIN_HOURS * 3600000) {
            throw bad(`This check-in was saved on the phone more than ${OFFLINE_CHECKIN_HOURS} hours ago, so it can no longer be sent. Ask the organizer to record your attendance.`);
        }

        let session = null;
        let direction = null;
        let method = 'code';
        if (b.qr) {
            method = 'qr';
            const raw = String(b.qr).trim();
            const match = /^(.+)-(in|out)$/.exec(raw);
            if (!match) throw bad('This QR code is not a UniFyle check-in code.');
            session = await Session.findOne({ qr_token: match[1] });
            direction = match[2];
            if (!session) throw new AppError('This QR code does not belong to any session.', HTTP_STATUS.NOT_FOUND);
        } else {
            const code = text(b.code, { max: 16, required: true, label: 'Session code' }).toUpperCase().replace(/\s+/g, '');
            const regs = await Registration.find({ user_id: userId }, { select: 'activity_id' });
            const candidates = regs.length ? (await Session.find({ activity_id: regs.map((r) => r.activity_id) })).filter((s) => s.short_code.toUpperCase().replace(/\s+/g, '') === code) : [];
            if (!candidates.length) throw new AppError('That code does not match a session of your activities.', HTTP_STATUS.NOT_FOUND);
            session = candidates.find((s) => when >= new Date(s.opens_at) && when <= new Date(s.closes_at)) ?? candidates[0];
            if (b.direction === 'in' || b.direction === 'out') direction = b.direction;
        }
        const activity = await Activity.findById(session.activity_id);
        await registeredActivity(userId, activity.id);
        if (when < new Date(session.opens_at)) throw bad(`Check-in for “${session.title}” opens at ${clock(session.opens_at)}.`);
        if (when > new Date(session.closes_at)) throw bad(`Check-in for “${session.title}” closed at ${clock(session.closes_at)}.`);

        const records = await Attendance.find({ session_id: session.id, user_id: userId });
        if (!direction) direction = records.some((r) => r.direction === 'in') ? 'out' : 'in';
        if (records.some((r) => r.direction === direction)) {
            throw new AppError(`You already checked ${direction} for “${session.title}”.`, HTTP_STATUS.CONFLICT);
        }
        if (direction === 'out' && !records.some((r) => r.direction === 'in')) throw bad(`Check in to “${session.title}” first.`);
        await Attendance.create({
            agency_id: activity.agency_id, session_id: session.id, user_id: userId, recorded_by: userId, client_id: clientId,
            direction, method, device_created_at: when, server_received_at: received, sync_status: 'synced',
        });
        return {
            ok: true, activityId: String(activity.id), agencyId: String(activity.agency_id), sessionTitle: session.title, direction,
            message: `Checked ${direction} to “${session.title}” at ${clock(when)}.`,
        };
    }, HTTP_STATUS.CREATED),

    /**
     * POST /feedback { sessionId, answers: { [questionId]: value }, anonymous, clientId }
     * Values: 1–5 (rating, stars, emoji, agree), 0–10 (scale10), { up, tags } (thumbs), an option (choice), text.
     */
    submitFeedback: run(async (userId, b) => {
        const session = await Session.findById(toId(b.sessionId, 'Session'));
        if (!session) throw notFound('Session');
        const { activity } = await registeredActivity(userId, session.activity_id);
        const clientId = text(b.clientId, { max: 64 }) || crypto.randomUUID();
        if (await Feedback.exists({ client_id: clientId })) return { ok: true, duplicate: true };
        if (await Feedback.exists({ session_id: session.id, user_id: userId })) throw new AppError('You already rated this session.', HTTP_STATUS.CONFLICT);
        if (!session.feedback_opens_at || new Date(session.feedback_opens_at) > new Date()) throw bad('Feedback opens when the session ends.');
        if (!(await Attendance.exists({ session_id: session.id, user_id: userId, direction: 'in' }))) throw bad('Check in to this session to rate it.');
        const sessions = await Session.find({ activity_id: activity.id });
        const records = await Attendance.find({ session_id: sessions.map((s) => s.id), user_id: userId });
        if (!completedSessionIds(sessions, records).has(session.id)) throw bad('Check out of this session to rate it.');
        const date = isoDate(session.session_date);
        const questions = (await FeedbackQuestion.find({ activity_id: activity.id, archived: false }, { sort: { sort_order: 1 } })).filter((q) => isoDate(q.form_date) === date);
        if (!questions.length) throw bad('This session has no feedback form.');

        const given = b.answers && typeof b.answers === 'object' ? b.answers : {};
        const rows = [];
        const comments = [];
        let overall = null;
        const fives = [];
        for (const q of questions) {
            const v = given[q.id] ?? given[String(q.id)];
            const empty = v === undefined || v === null || v === '';
            if (empty) {
                if (q.required) throw bad(`Answer: ${q.text}`);
                continue;
            }
            const row = { agency_id: activity.agency_id, question_id: q.id };
            if (FIVE_POINT.includes(q.qtype) || q.qtype === 'scale10') {
                const n = Number(v);
                const [lo, hi] = q.qtype === 'scale10' ? [0, 10] : [1, 5];
                if (!Number.isInteger(n) || n < lo || n > hi) throw bad(`Choose a value from ${lo} to ${hi} for: ${q.text}`);
                row.rating_value = n;
                if (FIVE_POINT.includes(q.qtype)) { fives.push(n); if (q.criterion === 'overall' && overall === null) overall = n; }
            } else if (q.qtype === 'thumbs') {
                const up = typeof v === 'object' ? !!v.up : !!v;
                const options = Array.isArray(q.options) ? q.options : [];
                row.rating_value = up ? 1 : 0;
                row.tags = Array.isArray(v?.tags) ? v.tags.filter((t) => options.includes(t)).slice(0, 12) : [];
            } else if (q.qtype === 'choice') {
                const options = Array.isArray(q.options) ? q.options : [];
                if (!options.includes(String(v))) throw bad(`Choose one of the options for: ${q.text}`);
                row.text_value = String(v);
            } else {
                const t = text(v, { max: 2000, label: 'Your answer' });
                if (!t) { if (q.required) throw bad(`Answer: ${q.text}`); continue; }
                row.text_value = t;
                comments.push(t);
            }
            rows.push(row);
        }
        const rating = overall ?? (fives.length ? Math.round(fives.reduce((x, y) => x + y, 0) / fives.length) : 0);
        const feedback = await Feedback.create({
            agency_id: activity.agency_id, session_id: session.id, user_id: userId, client_id: clientId, rating,
            comments: comments.join('\n\n') || null, is_anonymous: !!b.anonymous, submitted_at: new Date(),
        });
        if (rows.length) await FeedbackAnswer.insertMany(rows.map((r) => ({ ...r, feedback_id: feedback.id })));
        return loadActivity(userId, activity.id);
    }, HTTP_STATUS.CREATED),

    /**
     * PUT /reentry/:activityId { values: { summary, timeline, details, expected, support }, document: { name, data } | null }
     * Submits the reentry plan (drafts stay on the phone). A submitted plan cannot be changed.
     */
    submitReentry: run(async (userId, b, p) => {
        const { activity } = await registeredActivity(userId, p.activityId);
        const current = await ReentryPlan.findOne({ activity_id: activity.id, user_id: userId });
        if (current?.status === 'submitted') throw new AppError('Your reentry plan is already submitted.', HTTP_STATUS.CONFLICT);
        const v = b.values && typeof b.values === 'object' ? b.values : {};
        const fields = {
            summary: text(v.summary, { max: 255, required: true, label: 'Summary' }),
            timeline: text(v.timeline, { max: 255, label: 'Timeline' }) || null,
            details: text(v.details, { max: 10000, required: true, label: 'Details' }),
            expected_result: text(v.expected, { max: 5000, label: 'Expected result' }) || null,
            support_needed: text(v.support, { max: 5000, label: 'Support needed' }) || null,
            status: 'submitted',
            submitted_at: new Date(),
        };
        const file = b.document?.data
            ? await saveUpload(b.document, { folder: 'reentry', allowed: ['pdf', 'doc', 'docx', 'jpg', 'jpeg', 'png'], maxBytes: FILE_LIMIT, label: 'Plan document' })
            : null;
        if (file) Object.assign(fields, { file_ref: file.file_ref, file_name: file.file_name, size_bytes: file.size_bytes });
        if (current) await ReentryPlan.findByIdAndUpdate(current.id, fields);
        else await ReentryPlan.create({ agency_id: activity.agency_id, activity_id: activity.id, user_id: userId, client_id: text(b.clientId, { max: 64 }) || crypto.randomUUID(), ...fields });
        const user = await User.findById(userId);
        await notifyAdmins(activity.agency_id, 'Reentry plan submitted', `${fullName(user)} submitted a reentry plan for ${activity.title}.`, `/activities/${activity.id}`);
        return loadActivity(userId, activity.id);
    }),

    // POST /outputs { activityId, title, kind: 'Photo' | 'File' | 'Video', sessionId, file: { name, data }, clientId }
    addOutput: run(async (userId, b) => {
        const { activity } = await registeredActivity(userId, b.activityId);
        const clientId = text(b.clientId, { max: 64 }) || crypto.randomUUID();
        if (await OutputSubmission.exists({ client_id: clientId })) return loadActivity(userId, activity.id);
        const kind = OUTPUT_KIND[b.kind];
        if (!kind) throw bad('Choose Photo, File or Video.');
        let sessionId = null;
        if (b.sessionId) {
            const s = await Session.findOne({ id: toId(b.sessionId, 'Session'), activity_id: activity.id });
            if (!s) throw notFound('Session');
            sessionId = s.id;
        }
        const allowed = { photo: ['jpg', 'jpeg', 'png', 'webp', 'heic'], video: ['mp4', 'mov', 'm4v', '3gp'], file: null }[kind];
        const file = await saveUpload(b.file, { folder: 'outputs', allowed, maxBytes: kind === 'video' ? VIDEO_LIMIT : FILE_LIMIT, label: OUTPUT_LABEL[kind] });
        await OutputSubmission.create({
            agency_id: activity.agency_id, activity_id: activity.id, session_id: sessionId, user_id: userId, client_id: clientId,
            title: text(b.title, { max: 255, required: true, label: 'Title' }), kind,
            file_ref: file.file_ref, file_name: file.file_name, size_bytes: file.size_bytes, submitted_at: new Date(),
        });
        return loadActivity(userId, activity.id);
    }, HTTP_STATUS.CREATED),

    // DELETE /outputs/:id
    removeOutput: run(async (userId, b, p) => {
        const row = await OutputSubmission.findOne({ id: toId(p.id, 'Output'), user_id: userId });
        if (!row) throw notFound('Output');
        const cert = await Certificate.findOne({ activity_id: row.activity_id, user_id: userId });
        if (cert?.status === 'released') throw bad('Your certificate is already released, so your outputs are kept.');
        await OutputSubmission.findByIdAndDelete(row.id);
        await removeUpload(row.file_ref);
        return loadActivity(userId, row.activity_id);
    }),

    // PUT /notifications/read { ids: [...] }  (no ids: all)
    readNotifications: run(async (userId, b) => {
        const ids = Array.isArray(b.ids) ? b.ids.map(Number).filter((n) => Number.isInteger(n) && n > 0) : null;
        await Notification.updateMany({ user_id: userId, read_at: null, ...(ids ? { id: ids.concat(0) } : {}) }, { read_at: new Date() });
        return loadState(userId);
    }),

    /** GET /files/:kind/:id[?download=1]  - a file the participant may see: materials of their activities, their own uploads. */
    getFile: async (request, response, next) => {
        try {
            const userId = request.user.id;
            const id = toId(request.params.fid, 'File');
            let row = null;
            let name = 'file';
            const kind = request.params.kind;
            if (kind === 'material') {
                row = await Material.findById(id);
                if (row) await openActivity(userId, row.activity_id);
                name = row?.file_name ?? row?.title;
            } else if (kind === 'output') {
                row = await OutputSubmission.findOne({ id, user_id: userId });
                name = row?.file_name ?? row?.title;
            } else if (kind === 'reentry') {
                row = await ReentryPlan.findOne({ id, user_id: userId });
                name = row?.file_name ?? 'reentry-plan';
            } else if (kind === 'certificate') {
                row = await Certificate.findOne({ id, user_id: userId, status: 'released' });
                name = row?.file_name ?? 'certificate';
            }
            if (!row?.file_ref) throw notFound('File');
            await sendUpload(response, row.file_ref, name, { inline: request.query.download !== '1' });
        } catch (error) {
            next(error);
        }
    },

    /** For the messaging routes: request.agency as the console's messaging controller expects it. */
    agencyContext: async (request, response, next) => {
        try {
            const { agency } = await memberAgency(request.user.id, request.params.agencyId);
            request.agency = { agencyId: agency.id, shortName: agency.short_name, userId: request.user.id, roleName: PARTICIPANT_ROLE, isAdmin: false };
            next();
        } catch (error) {
            next(error);
        }
    },

    /** POST /agencies/:agencyId/messaging/contact  - a direct conversation with the organization (its Agency Administrator). */
    contactAgency: async (request, response, next) => {
        try {
            const admin = await AgencyRole.findOne({ agency_id: request.agency.agencyId, name: ADMIN_ROLE });
            const admins = admin ? await AgencyMembership.find({ agency_id: request.agency.agencyId, role_id: admin.id, status: 'active' }, { sort: { joined_at: 1 } }) : [];
            if (!admins.length) throw new AppError('This organization has no one to message yet.', HTTP_STATUS.CONFLICT);
            request.body = { userId: admins[0].user_id };
            next();
        } catch (error) {
            next(error);
        }
    },
};

module.exports = MobileController;
