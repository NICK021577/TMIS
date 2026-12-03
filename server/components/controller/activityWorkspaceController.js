const crypto = require('crypto');
const User = require('../models/userModel');
const Agency = require('../models/agencyModel');
const AgencyRole = require('../models/agencyRoleModel');
const AgencyMembership = require('../models/agencyMembershipModel');
const Activity = require('../models/activityModel');
const Registration = require('../models/registrationModel');
const Session = require('../models/sessionModel');
const Staffing = require('../models/staffingModel');
const Resource = require('../models/resourceModel');
const Material = require('../models/materialModel');
const Document = require('../models/documentModel');
const DocumentType = require('../models/documentTypeModel');
const Attendance = require('../models/attendanceModel');
const Feedback = require('../models/feedbackModel');
const FeedbackQuestion = require('../models/feedbackQuestionModel');
const FeedbackAnswer = require('../models/feedbackAnswerModel');
const OutputSubmission = require('../models/outputSubmissionModel');
const ReentryPlan = require('../models/reentryPlanModel');
const Certificate = require('../models/certificateModel');
const CertificateRule = require('../models/certificateRuleModel');
const ActivityReport = require('../models/activityReportModel');
const ActivityReportSection = require('../models/activityReportSectionModel');
const Notification = require('../models/notificationModel');
const AuditLog = require('../models/auditLogModel');
const { HTTP_STATUS } = require('../config/constants');
const { AppError } = require('../middleware/errorHandler');
const { PARTICIPANT_ROLE } = require('../utils/workspace');
const { RESOURCE_TYPE, RESOURCE_TYPE_LABEL } = require('../utils/labels');
const { isoDate, shortDate, clock, fullName } = require('../utils/format');
const { saveUpload, sendUpload, removeUpload, formatSize } = require('../utils/files');
const { completedSessionIds, feedbackProgress } = require('../utils/attendance');

/**
 * Inside one activity (the activity workspace of the web console): days, sessions and their materials, staffing,
 * resources, documents, attendance, feedback forms and results, outputs, reentry plans, certificates and reports.
 *
 *   GET /api/workspace/activities/:id/workspace   everything the tabs show, in the shapes they already use
 *   every write                                   answers with the same, fresh
 *
 * Who may change what follows the person's role IN THIS ACTIVITY (Staffing tab), like client/src/lib/activityAccess.js.
 * Files travel as data URLs in the JSON body and are kept under server/uploads (utils/files.js).
 */

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const FILE_LIMIT = 10 * 1048576;
const DOC_FILES = ['pdf', 'jpg', 'jpeg', 'png'];
const ATTENDANCE_SHEET = 'Attendance sheet';

/* ── what each role in an activity may change (client/src/lib/activityAccess.js) ── */
const ACTIVITY_ROLES = ['Committee', 'Facilitator', 'Resource person', 'Support staff'];
const MODULES = ['plan', 'sessions', 'staffing', 'participants', 'attendance', 'resources', 'budget', 'documents', 'outputs', 'feedback', 'reentry', 'certificates', 'report'];
const EDIT = {
    Committee: MODULES,
    Facilitator: ['sessions', 'materials', 'attendance', 'documents', 'outputs', 'feedback'],
    'Resource person': ['materials'],
    'Support staff': ['attendance'],
};
const STAFF_STATUS = ['Assigned', 'Pending', 'Declined'];
const RESOURCE_STATUS = ['Confirmed', 'Partial', 'Pending'];

/** Feedback question types: console label <-> feedback_question.qtype */
const QTYPE = { Rating: 'rating', Stars: 'stars', Emoji: 'emoji', 'Agree scale': 'agree', '0–10 scale': 'scale10', Thumbs: 'thumbs', Choice: 'choice', 'Open text': 'text' };
const QTYPE_LABEL = Object.fromEntries(Object.entries(QTYPE).map(([k, v]) => [v, k]));
const FIVE_POINT = ['rating', 'stars', 'emoji', 'agree'];
const CRITERIA = ['overall', 'content', 'speaker', 'venue', 'recommend'];

const SECTION_KEYS = ['summary', 'objectives', 'delivery', 'feedback', 'budget', 'outputs', 'recommendations'];
const REPORT_STATUS = ['generated', 'reviewed', 'final'];

const CERT_DEFAULTS = { mode: 'auto', template: null, autoRelease: true };

/* ── small helpers ───────────────────────────────────────────────────── */

const byKey = (rows, key) => rows.reduce((map, row) => {
    (map[row[key]] ??= []).push(row);
    return map;
}, {});
const pad = (n) => String(n).padStart(2, '0');

function toId(value, what = 'Item') {
    const id = Number(value);
    if (!Number.isInteger(id) || id <= 0 || id > 2147483647) throw new AppError(`${what} not found`, HTTP_STATUS.NOT_FOUND);
    return id;
}

function text(value, { max = 255, required, label = 'This field' } = {}) {
    const v = String(value ?? '').trim();
    if (required && !v) throw new AppError(`${label} is required.`, HTTP_STATUS.BAD_REQUEST);
    if (v.length > max) throw new AppError(`${label} must be at most ${max} characters.`, HTTP_STATUS.BAD_REQUEST);
    return v;
}

function oneOf(value, list, label) {
    if (!list.includes(value)) throw new AppError(`Choose a valid ${label}.`, HTTP_STATUS.BAD_REQUEST);
    return value;
}

const bad = (message) => new AppError(message, HTTP_STATUS.BAD_REQUEST);

function audit(ctx, action, targetType, targetLabel, detail) {
    return AuditLog.create({
        agency_id: ctx.agencyId, action, target_type: targetType, target_label: String(targetLabel).slice(0, 255), detail: detail ?? null, created_by: ctx.userId,
    });
}

/** A Date for a day and "HH:MM" in Philippine time. */
const at = (day, hm) => new Date(`${day}T${hm}:00+08:00`);
const hhmm = (t) => String(t ?? '').slice(0, 5);

/** "08:30", "10:30" -> "8:30–10:30 AM" (same as client/src/lib/sessions.js timeText) */
function timeText(start, end) {
    const to12 = (t) => { const [h, m] = t.split(':').map(Number); return `${((h + 11) % 12) + 1}:${pad(m)} ${h >= 12 ? 'PM' : 'AM'}`; };
    const [a, b] = [to12(start), to12(end)];
    return a.slice(-2) === b.slice(-2) ? `${a.replace(/ (AM|PM)$/, '')}–${b}` : `${a}–${b}`;
}

function sessionStatus(s, now = Date.now()) {
    const day = isoDate(s.session_date);
    if (now < at(day, hhmm(s.start_time)).getTime()) return 'Upcoming';
    if (now > at(day, hhmm(s.end_time)).getTime()) return 'Completed';
    return 'Ongoing';
}
const hasStarted = (s, now = Date.now()) => now >= at(isoDate(s.session_date), hhmm(s.start_time)).getTime();

/** The file of a stored row, as the console's document previews use it. */
function fileOf(kind, row, name) {
    const ext = String(name ?? '').split('.').pop().toLowerCase();
    const mime = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', mp4: 'video/mp4' }[ext];
    const url = `/api/workspace/files/${kind}/${row.id}`;
    return { url, downloadUrl: `${url}?download=1`, ...(mime ? { mime } : {}) };
}

const uploaded = (d) => shortDate(d);

/* ── the activity's days ─────────────────────────────────────────────── */

function dateList(start, end) {
    const out = [];
    const d = new Date(`${start}T00:00:00Z`);
    const last = new Date(`${end}T00:00:00Z`);
    while (d <= last && out.length < 62) {
        out.push(d.toISOString().slice(0, 10));
        d.setUTCDate(d.getUTCDate() + 1);
    }
    return out;
}

function dayLabel(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    return `${MONTHS[m - 1]} ${d}, ${WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}`;
}

/** Days of an activity: its dates (start to end), or the list kept in details.days once a day was added or removed. */
function daysOf(activity) {
    const extra = activity.details ?? {};
    if (extra.datesTbd) return [];
    const list = Array.isArray(extra.days) && extra.days.length ? [...extra.days].sort() : dateList(isoDate(activity.start_date), isoDate(activity.end_date));
    return list.map((date, i) => ({ n: i + 1, date, label: dayLabel(date) }));
}

function dateOfDay(activity, n) {
    const day = daysOf(activity).find((d) => d.n === Number(n));
    if (!day) throw bad('Choose a day of this activity.');
    return day.date;
}

/* ── access ──────────────────────────────────────────────────────────── */

async function ownActivity(ctx, id) {
    const activity = await Activity.findOne({ id: toId(id, 'Activity'), agency_id: ctx.agencyId });
    if (!activity) throw new AppError('Activity not found', HTTP_STATUS.NOT_FOUND);
    return activity;
}

/** The person's roles in this activity (from Staffing), leaving out assignments they declined. */
async function rolesIn(ctx, activityId) {
    const rows = await Staffing.find({ activity_id: activityId, user_id: ctx.userId });
    return [...new Set(rows.filter((r) => r.status !== 'Declined' && r.activity_role).map((r) => r.activity_role))];
}

async function requireEdit(ctx, activity, module) {
    if (ctx.isAdmin) return;
    const roles = await rolesIn(ctx, activity.id);
    if (roles.some((r) => EDIT[r]?.includes(module))) return;
    throw new AppError('Your role in this activity cannot change this. Ask the activity committee.', HTTP_STATUS.FORBIDDEN);
}

/** A row of this activity, or 404. */
async function inActivity(Model, activity, id, what) {
    const row = await Model.findOne({ id: toId(id, what), activity_id: activity.id });
    if (!row) throw new AppError(`${what} not found`, HTTP_STATUS.NOT_FOUND);
    return row;
}

async function docTypeId(ctx, name) {
    const clean = text(name, { max: 255, required: true, label: 'Document type' });
    const rows = await DocumentType.find({ agency_id: ctx.agencyId });
    const found = rows.find((r) => r.name.toLowerCase() === clean.toLowerCase());
    if (found) return found.id;
    return (await DocumentType.create({ agency_id: ctx.agencyId, name: clean, required_at_creation: false, created_by: ctx.userId })).id;
}

async function store(upload, folder, label, allowed) {
    return saveUpload(upload, { folder, allowed, maxBytes: FILE_LIMIT, label });
}

/* ── loading ─────────────────────────────────────────────────────────── */

/** Registered participants of the activity with their names, oldest registration first. */
async function participantsOf(activity) {
    const regs = await Registration.find({ activity_id: activity.id }, { sort: { registered_at: 1, id: 1 } });
    if (!regs.length) return [];
    const ids = regs.map((r) => r.user_id);
    const [users, memberships] = await Promise.all([
        User.find({ id: ids }),
        AgencyMembership.find({ agency_id: activity.agency_id, user_id: ids }),
    ]);
    const userById = Object.fromEntries(users.map((u) => [u.id, u]));
    const memberOf = Object.fromEntries(memberships.map((m) => [m.user_id, m]));
    return regs.filter((r) => userById[r.user_id]).map((r) => {
        const u = userById[r.user_id];
        const invited = memberOf[u.id]?.status === 'invited';
        return { userId: u.id, name: invited ? u.email : fullName(u), email: u.email, agency: memberOf[u.id]?.affiliation ?? '' };
    });
}

/** People who can be assigned as staff: everyone in the agency who uses the web console. */
async function staffOptions(ctx) {
    const roles = await AgencyRole.find({ agency_id: ctx.agencyId });
    const consoleRoles = roles.filter((r) => r.name !== PARTICIPANT_ROLE);
    if (!consoleRoles.length) return [];
    const roleName = Object.fromEntries(consoleRoles.map((r) => [r.id, r.name]));
    const memberships = await AgencyMembership.find({ agency_id: ctx.agencyId, role_id: consoleRoles.map((r) => r.id), status: ['active', 'invited'] });
    const users = memberships.length ? await User.find({ id: memberships.map((m) => m.user_id) }) : [];
    const userById = Object.fromEntries(users.map((u) => [u.id, u]));
    return memberships.filter((m) => userById[m.user_id]).map((m) => ({
        userId: m.user_id, name: fullName(userById[m.user_id]), email: userById[m.user_id].email, role: roleName[m.role_id], roleId: m.role_id,
    })).sort((a, b) => a.name.localeCompare(b.name));
}

/** Feedback numbers per session (same shape as the former SESSION_FEEDBACK), responses and comments. */
function feedbackOf({ sessions, dayOfDate, feedbacks, answers, questions, attendeesOf, registered }) {
    const qById = Object.fromEntries(questions.map((q) => [q.id, q]));
    const answersOf = byKey(answers, 'feedback_id');
    const bySession = byKey(feedbacks, 'session_id');
    const stats = {};
    const comments = [];
    const responses = [];

    for (const s of sessions) {
        const list = bySession[s.id] ?? [];
        if (!list.length) continue;
        const dist = [5, 4, 3, 2, 1].map((star) => list.filter((f) => f.rating === star).length);
        const crit = { content: [], speaker: [], venue: [] };
        const recommend = [];
        for (const f of list) {
            for (const a of answersOf[f.id] ?? []) {
                const q = qById[a.question_id];
                if (!q || a.rating_value == null) continue;
                if (crit[q.criterion] && FIVE_POINT.includes(q.qtype)) crit[q.criterion].push(a.rating_value);
                if (q.criterion === 'recommend') {
                    // "Would recommend": 9–10 on a 0–10 scale (promoters), 4–5 on a five-point scale, or thumbs up
                    recommend.push(q.qtype === 'scale10' ? a.rating_value >= 9 : q.qtype === 'thumbs' ? a.rating_value === 1 : a.rating_value >= 4);
                }
            }
        }
        const avg = (xs) => (xs.length ? Math.round((xs.reduce((x, y) => x + y, 0) / xs.length) * 100) / 100 : null);
        // with no attendance recorded at all, everyone registered is counted
        const eligible = attendeesOf[s.id] ? attendeesOf[s.id].size : registered;
        stats[s.id] = {
            eligible: Math.max(eligible, list.length),
            dist,
            criteria: Object.fromEntries(Object.entries(crit).filter(([, xs]) => xs.length).map(([k, xs]) => [k, avg(xs)])),
            recommend: recommend.length ? Math.round((recommend.filter(Boolean).length / recommend.length) * 100) : null,
        };
        for (const f of list) {
            if (f.comments?.trim()) {
                comments.push({ id: f.id, name: f.is_anonymous ? 'Anonymous' : 'Participant', session: s.title, sessionId: s.id, rating: f.rating, date: shortDate(f.submitted_at), comment: f.comments.trim() });
            }
            const values = {};
            for (const a of answersOf[f.id] ?? []) {
                const q = qById[a.question_id];
                if (!q) continue;
                if (q.qtype === 'thumbs') values[q.id] = a.rating_value == null ? '' : { up: a.rating_value === 1, tags: Array.isArray(a.tags) ? a.tags : [] };
                else if (q.qtype === 'choice' || q.qtype === 'text') values[q.id] = a.text_value ?? '';
                else values[q.id] = a.rating_value ?? '';
            }
            responses.push({
                id: f.id, sessionId: s.id, day: dayOfDate[isoDate(s.session_date)] ?? 0,
                submitted: `${shortDate(f.submitted_at).replace(/, \d{4}$/, '')}, ${clock(f.submitted_at)}`, at: new Date(f.submitted_at).getTime(), answers: values,
            });
        }
    }
    responses.sort((a, b) => a.at - b.at);
    return { stats, comments, responses: responses.map(({ at: _at, ...r }) => r) };
}

const questionOut = (q) => ({
    id: q.id, text: q.text, type: QTYPE_LABEL[q.qtype], required: !!q.required,
    ...(Array.isArray(q.options) ? { options: q.options } : {}), ...(q.criterion ? { criterion: q.criterion } : {}),
});

/** Points of a day's attendance: AM in, AM out, PM in, PM out (the first check-in, the last check-out). */
function pointsOf(records, sessionsOfDay) {
    const NOT_YET = { status: 'Not yet', time: '' };
    const point = (period, direction) => {
        const ids = new Set(sessionsOfDay.filter((s) => s.period === period).map((s) => s.id));
        const hits = records.filter((r) => ids.has(r.session_id) && r.direction === direction)
            .sort((a, b) => new Date(a.device_created_at) - new Date(b.device_created_at));
        const hit = direction === 'in' ? hits[0] : hits[hits.length - 1];
        if (!hit) return NOT_YET;
        const status = hit.sync_status !== 'synced' ? 'Pending sync' : direction === 'in' ? 'Checked in' : 'Checked out';
        return { status, time: clock(hit.device_created_at), method: hit.method };
    };
    return { amIn: point('AM', 'in'), amOut: point('AM', 'out'), pmIn: point('PM', 'in'), pmOut: point('PM', 'out') };
}

async function certificateSettings(activity) {
    const rule = await CertificateRule.findOne({ activity_id: activity.id });
    const saved = activity.details?.certificates ?? {};
    return {
        mode: saved.mode === 'manual' ? 'manual' : 'auto',
        template: saved.template ?? null,
        minAttendance: rule ? Number(rule.min_attendance_pct) : 80,
        rules: {
            feedback: rule ? !!rule.require_feedback : true,
            reentry: rule ? !!rule.require_reentry_plan : true,
            output: rule ? !!rule.require_output : true,
            auto: saved.autoRelease ?? CERT_DEFAULTS.autoRelease,
        },
    };
}

const certificateNo = (agency, activityId, userId) => `${agency.short_name}-${activityId}-${String(userId).padStart(4, '0')}`;

/** Eligibility of every registered participant, from attendance, feedback, reentry plans and outputs. */
function certificateRows({ people, sessions, held, ratable, attendance, feedbacks, plans, outputs, certificates, settings }) {
    const heldIds = new Set(held.map((s) => s.id));
    const inBy = byKey(attendance.filter((a) => a.direction === 'in' && heldIds.has(a.session_id)), 'user_id');
    const recordsBy = byKey(attendance, 'user_id');
    const fbBy = byKey(feedbacks, 'user_id');
    const planBy = Object.fromEntries(plans.map((p) => [p.user_id, p]));
    const outBy = byKey(outputs, 'user_id');
    const certBy = Object.fromEntries(certificates.map((c) => [c.user_id, c]));
    return people.map((p) => {
        const attended = new Set((inBy[p.userId] ?? []).map((a) => a.session_id));
        const rated = new Set((fbBy[p.userId] ?? []).map((f) => f.session_id));
        // feedback is due for every completed session (checked in and out) whose day has a feedback form
        const feedbackDone = feedbackProgress({ sessions, records: recordsBy[p.userId] ?? [], ratable, rated }).done;
        const reentry = planBy[p.userId]?.status === 'submitted';
        const output = (outBy[p.userId] ?? []).length > 0;
        const pct = held.length ? (attended.size / held.length) * 100 : 0;
        const eligible = held.length > 0 && pct >= settings.minAttendance
            && (!settings.rules.feedback || feedbackDone) && (!settings.rules.reentry || reentry) && (!settings.rules.output || output);
        const cert = certBy[p.userId];
        return {
            id: p.userId, userId: p.userId, name: p.name,
            attended: `${attended.size} of ${held.length}`,
            feedback: feedbackDone ? 'Done' : 'Pending',
            reentry: reentry ? 'Submitted' : 'Pending',
            output: output ? 'Submitted' : 'Pending',
            cert: cert?.status === 'released' ? 'Released' : eligible ? 'Eligible' : 'Not eligible',
            number: cert?.certificate_no ?? null,
            ...(cert?.file_ref ? { file: { file: cert.file_name ?? 'Certificate', type: 'Certificate', ...fileOf('certificate', cert, cert.file_name) } } : {}),
        };
    });
}

async function loadWorkspace(ctx, activityId) {
    const activity = await Activity.findById(activityId);
    const agency = await Agency.findById(ctx.agencyId);
    const days = daysOf(activity);
    const dayOfDate = Object.fromEntries(days.map((d) => [d.date, d.n]));

    const sessionRows = await Session.find({ activity_id: activity.id }, { sort: { session_date: 1, start_time: 1, id: 1 } });
    const sessionIds = sessionRows.map((s) => s.id).concat(0);
    const [staffing, resources, materials, documents, attendance, feedbacks, questions, outputs, plans, certificates, reports, people, options, settings, docTypes] = await Promise.all([
        Staffing.find({ activity_id: activity.id }, { sort: { id: 1 } }),
        Resource.find({ activity_id: activity.id }, { sort: { id: 1 } }),
        Material.find({ activity_id: activity.id }, { sort: { id: 1 } }),
        Document.find({ activity_id: activity.id }, { sort: { uploaded_at: -1, id: -1 } }),
        Attendance.find({ session_id: sessionIds }),
        Feedback.find({ session_id: sessionIds }),
        FeedbackQuestion.find({ activity_id: activity.id }, { sort: { form_date: 1, sort_order: 1, id: 1 } }),
        OutputSubmission.find({ activity_id: activity.id }, { sort: { submitted_at: -1, id: -1 } }),
        ReentryPlan.find({ activity_id: activity.id }),
        Certificate.find({ activity_id: activity.id }),
        ActivityReport.find({ activity_id: activity.id }, { sort: { version: 1 } }),
        participantsOf(activity),
        staffOptions(ctx),
        certificateSettings(activity),
        DocumentType.find({ agency_id: ctx.agencyId }),
    ]);
    const answers = feedbacks.length ? await FeedbackAnswer.find({ feedback_id: feedbacks.map((f) => f.id) }) : [];
    const sections = reports.length ? await ActivityReportSection.find({ report_id: reports.map((r) => r.id) }, { sort: { sort_order: 1 } }) : [];
    const userIds = [...new Set([...staffing.map((s) => s.user_id), ...reports.flatMap((r) => [r.created_by, r.reviewed_by, r.finalized_by]).filter(Boolean)])];
    const users = userIds.length ? await User.find({ id: userIds }) : [];
    const nameOf = Object.fromEntries(users.map((u) => [u.id, fullName(u)]));
    const emailOf = Object.fromEntries(users.map((u) => [u.id, u.email]));
    const typeName = Object.fromEntries(docTypes.map((t) => [t.id, t.name]));
    const now = Date.now();

    /* sessions */
    const materialsOf = byKey(materials, 'session_id');
    const sessions = sessionRows.map((s) => {
        const date = isoDate(s.session_date);
        const start = hhmm(s.start_time);
        const end = hhmm(s.end_time);
        const mats = (materialsOf[s.id] ?? []).map((m) => ({
            id: m.id, file: m.file_name ?? m.title, type: 'Session material', size: m.size_bytes ? formatSize(m.size_bytes) : '', uploaded: uploaded(m.uploaded_at),
            ...fileOf('material', m, m.file_name ?? m.title),
        }));
        return {
            id: s.id, day: dayOfDate[date] ?? 0, period: s.period, date: `${MONTHS[Number(date.slice(5, 7)) - 1].slice(0, 3)} ${Number(date.slice(8))}`, isoDate: date,
            start, end, time: timeText(start, end), title: s.title, speaker: s.speaker ?? nameOf[s.resource_person_id] ?? '', speakerUserId: s.resource_person_id ?? null, room: s.room ?? '',
            files: mats.length, materials: mats, status: sessionStatus(s, now), code: s.short_code, qr: s.qr_token,
        };
    });

    /* staffing, one list per day */
    const staffByDate = byKey(staffing.map((s) => ({ ...s, day: s.duty_date ? isoDate(s.duty_date) : null })), 'day');
    const staffDays = days.map((d) => ({
        n: d.n, label: d.label, date: d.date,
        staff: (staffByDate[d.date] ?? []).map((s) => ({
            id: s.id, userId: s.user_id, name: nameOf[s.user_id] ?? 'Unknown', email: emailOf[s.user_id], role: s.activity_role ?? 'Support staff', duty: s.duty ?? '', status: s.status,
        })),
    }));

    /* documents and paper attendance sheets */
    const sheets = [];
    const docs = [];
    for (const d of documents) {
        const type = typeName[d.doc_type_id] ?? 'Other';
        const base = { id: d.id, file: d.file_name, size: formatSize(d.size_bytes), uploaded: uploaded(d.uploaded_at), ...fileOf('document', d, d.file_name) };
        if (type === ATTENDANCE_SHEET && d.attendance_date) {
            sheets.push({ ...base, day: dayOfDate[isoDate(d.attendance_date)] ?? 0, covers: d.session_id ? String(d.session_id) : d.period ?? 'Whole day', note: d.note ?? '' });
        } else docs.push({ ...base, type });
    }

    /* attendance per participant and day */
    const byUser = byKey(attendance, 'user_id');
    const sessionsByDate = byKey(sessionRows.map((s) => ({ ...s, date: isoDate(s.session_date) })), 'date');
    const attendanceRows = people.map((p) => ({
        ...p,
        days: Object.fromEntries(days.map((d) => [d.n, pointsOf(byUser[p.userId] ?? [], sessionsByDate[d.date] ?? [])])),
    }));

    /* feedback */
    // who can answer for each session: those who completed it (checked in and out)
    const attendeesOf = {};
    for (const [userId, records] of Object.entries(byKey(attendance, 'user_id'))) {
        const completed = completedSessionIds(sessionRows, records);
        for (const a of records) {
            if (a.direction !== 'in') continue;
            const set = (attendeesOf[a.session_id] ??= new Set());
            if (completed.has(a.session_id)) set.add(userId);
        }
    }
    const live = questions.filter((q) => !q.archived);
    const formDates = [...new Set([...(activity.details?.feedbackForms ?? []), ...live.map((q) => isoDate(q.form_date)).filter(Boolean)])];
    const feedbackForms = formDates.filter((date) => dayOfDate[date]).sort().map((date) => ({
        id: date, day: dayOfDate[date], questions: live.filter((q) => isoDate(q.form_date) === date).map(questionOut),
    }));
    const feedback = {
        ...feedbackOf({ sessions: sessionRows, dayOfDate, feedbacks, answers, questions, attendeesOf, registered: people.length }),
        // every question ever asked, so answers to a removed question still have a heading
        questions: questions.map((q) => ({ ...questionOut(q), day: dayOfDate[isoDate(q.form_date)] ?? 0, archived: !!q.archived })),
    };

    /* outputs and reentry plans */
    const personName = Object.fromEntries(people.map((p) => [p.userId, p.name]));
    const sessionTitle = Object.fromEntries(sessionRows.map((s) => [s.id, s.title]));
    const KIND = { photo: 'Photo', file: 'File', video: 'Video' };
    const outputRows = outputs.map((o) => ({
        id: o.id, participant: personName[o.user_id] ?? 'Participant', userId: o.user_id, title: o.title, type: KIND[o.kind] ?? 'File',
        file: o.file_name ?? o.title, size: formatSize(o.size_bytes), submitted: shortDate(o.submitted_at), session: sessionTitle[o.session_id] ?? '—',
        ...fileOf('output', o, o.file_name ?? o.title),
    }));
    const planOf = Object.fromEntries(plans.map((p) => [p.user_id, p]));
    const reentry = people.map((p) => {
        const plan = planOf[p.userId];
        if (!plan || plan.status !== 'submitted') return { id: p.userId, userId: p.userId, name: p.name, summary: '—', timeline: '—', status: 'Pending', details: '', result: '', support: '', doc: null };
        return {
            id: p.userId, userId: p.userId, name: p.name, summary: plan.summary, timeline: plan.timeline || 'Flexible, no fixed date', status: 'Submitted',
            details: plan.details, result: plan.expected_result ?? '', support: plan.support_needed ?? '', submitted: shortDate(plan.submitted_at),
            doc: plan.file_ref ? { file: plan.file_name ?? 'Reentry plan', size: plan.size_bytes ? formatSize(plan.size_bytes) : '', ...fileOf('reentry', plan, plan.file_name) } : null,
        };
    });

    /* certificates */
    const held = sessionRows.filter((s) => hasStarted(s, now));
    const ratable = new Set(held.filter((s) => formDates.includes(isoDate(s.session_date))).map((s) => s.id));
    const rows = certificateRows({ people, sessions: sessionRows, held, ratable, attendance, feedbacks, plans, outputs, certificates, settings });

    /* reports */
    const sectionsOf = byKey(sections, 'report_id');
    const stamp = (d) => (d ? new Date(d).toLocaleString('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : null);
    const reportVersions = reports.map((r) => ({
        id: r.id, v: r.version, status: r.status, snapshot: r.input_snapshot,
        sections: (sectionsOf[r.id] ?? []).map((s) => ({ id: s.section_key, title: s.title, text: s.body, edited: !!s.is_edited })),
        createdAt: stamp(r.created_at), createdBy: nameOf[r.created_by] ?? '',
        reviewedBy: r.reviewed_by ? nameOf[r.reviewed_by] ?? '' : null, reviewedAt: stamp(r.reviewed_at),
        finalizedBy: r.finalized_by ? nameOf[r.finalized_by] ?? '' : null, finalizedAt: stamp(r.finalized_at),
    }));

    return {
        activityId: activity.id,
        joinCode: activity.join_code,
        days: days.map(({ n, date, label }) => ({ n, date, label })),
        sessions,
        staffDays,
        staffOptions: options.map(({ roleId: _r, ...o }) => o),
        resources: resources.map((r) => ({
            id: r.id, type: RESOURCE_TYPE_LABEL[r.resource_type] ?? 'Other', resource: r.name, unit: r.unit,
            needed: Number(r.qty_needed), allocatedQty: Number(r.qty_allocated),
            allocated: `${Number(r.qty_allocated)} of ${Number(r.qty_needed)}${r.unit ? ` ${r.unit}` : ''}`, status: r.status,
        })),
        documents: docs,
        attendanceSheets: sheets,
        attendance: attendanceRows,
        feedbackForms,
        feedback,
        outputs: outputRows,
        reentry,
        certificates: { ...settings, rows },
        reports: reportVersions,
        myRoles: await rolesIn(ctx, activity.id),
    };
}

/** Answers with the fresh workspace of the activity (plus what the handler returns). */
const handler = (fn, status = HTTP_STATUS.OK) => async (request, response, next) => {
    try {
        const ctx = request.agency;
        const activity = await ownActivity(ctx, request.params.id);
        const extra = await fn(ctx, activity, request.body || {}, request.params);
        response.status(status).json({ ...(await loadWorkspace(ctx, activity.id)), ...(extra || {}) });
    } catch (error) {
        next(error);
    }
};

/* ── sessions ────────────────────────────────────────────────────────── */

async function sessionFields(ctx, activity, b) {
    const date = dateOfDay(activity, b.day);
    const period = oneOf(b.period, ['AM', 'PM'], 'period');
    const start = String(b.start ?? '');
    const end = String(b.end ?? '');
    if (!TIME_PATTERN.test(start) || !TIME_PATTERN.test(end)) throw bad('Enter the start and end times.');
    if (end <= start) throw bad('The session ends before it starts.');
    const speaker = text(b.speaker, { required: true, label: 'Resource person' });
    // Link the resource person's account when the name matches someone in the agency ("Dr. Ana B. Lucero" matches Ana Lucero)
    const words = (s) => s.toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter((w) => w.length > 1);
    const typed = new Set(words(speaker));
    const match = (await staffOptions(ctx)).find((o) => words(o.name).every((w) => typed.has(w)));
    const opens = at(date, start);
    const closes = at(date, end);
    return {
        title: text(b.title, { required: true, label: 'Session title' }),
        session_date: date,
        period,
        start_time: start,
        end_time: end,
        room: text(b.room, { required: true, label: 'Venue' }),
        speaker,
        resource_person_id: match?.userId ?? null,
        // QR check-in opens 30 minutes before the session and closes 30 minutes after it; feedback opens when it ends
        opens_at: new Date(opens.getTime() - 30 * 60000),
        closes_at: new Date(closes.getTime() + 30 * 60000),
        feedback_opens_at: closes,
    };
}

const shortCode = () => crypto.randomBytes(4).toString('hex').slice(0, 6).toUpperCase();

/* ── feedback forms ──────────────────────────────────────────────────── */

function questionFields(q) {
    const type = QTYPE[q.type];
    if (!type) throw bad('Choose a valid question type.');
    const options = Array.isArray(q.options) ? q.options.map((o) => String(o).trim().slice(0, 60)).filter(Boolean).slice(0, 12) : null;
    return {
        text: text(q.text, { max: 500, label: 'Question' }),
        qtype: type,
        criterion: CRITERIA.includes(q.criterion) ? q.criterion : null,
        options: ['choice', 'thumbs'].includes(type) ? options ?? [] : null,
        required: !!q.required,
    };
}

/* ── handlers ────────────────────────────────────────────────────────── */

const ActivityWorkspaceController = {

    // GET /activities/:id/workspace
    getWorkspace: handler(async () => {}),

    /* Days. POST /days { date } adds a day; DELETE /days/:date removes one (and its staff assignments). */
    addDay: handler(async (ctx, activity, b) => {
        await requireEdit(ctx, activity, 'staffing');
        const date = String(b.date ?? '');
        if (!DATE_PATTERN.test(date) || Number.isNaN(Date.parse(date))) throw bad('Choose a valid date.');
        const days = daysOf(activity).map((d) => d.date);
        if (activity.details?.datesTbd) throw bad('Set the activity dates first.');
        if (days.includes(date)) throw bad('This day is already part of the activity.');
        const next = [...days, date].sort();
        await Activity.findByIdAndUpdate(activity.id, {
            details: { ...(activity.details ?? {}), days: next },
            start_date: next[0] < isoDate(activity.start_date) ? next[0] : isoDate(activity.start_date),
            end_date: next[next.length - 1] > isoDate(activity.end_date) ? next[next.length - 1] : isoDate(activity.end_date),
            updated_by: ctx.userId,
        });
    }, HTTP_STATUS.CREATED),
    removeDay: handler(async (ctx, activity, b, p) => {
        await requireEdit(ctx, activity, 'staffing');
        const days = daysOf(activity).map((d) => d.date);
        if (!days.includes(p.date)) throw new AppError('Day not found', HTTP_STATUS.NOT_FOUND);
        if (days.length < 2) throw bad('An activity needs at least one day.');
        const sessions = (await Session.find({ activity_id: activity.id })).filter((s) => isoDate(s.session_date) === p.date);
        if (sessions.length) throw new AppError(`This day still has ${sessions.length} session${sessions.length === 1 ? '' : 's'}. Move or delete ${sessions.length === 1 ? 'it' : 'them'} first.`, HTTP_STATUS.CONFLICT);
        await Staffing.deleteMany({ activity_id: activity.id, duty_date: p.date });
        const questions = (await FeedbackQuestion.find({ activity_id: activity.id })).filter((q) => isoDate(q.form_date) === p.date);
        await retireQuestions(questions);
        const rest = days.filter((d) => d !== p.date);
        await Activity.findByIdAndUpdate(activity.id, {
            details: { ...(activity.details ?? {}), days: rest, feedbackForms: (activity.details?.feedbackForms ?? []).filter((d) => d !== p.date) },
            // the activity's dates follow its days
            start_date: rest[0],
            end_date: rest[rest.length - 1],
            updated_by: ctx.userId,
        });
    }),

    /* Sessions */
    createSession: handler(async (ctx, activity, b) => {
        await requireEdit(ctx, activity, 'sessions');
        const fields = await sessionFields(ctx, activity, b);
        const row = await Session.create({
            agency_id: ctx.agencyId, activity_id: activity.id, session_type: 'session', ...fields,
            qr_token: crypto.randomBytes(24).toString('hex'), short_code: shortCode(), created_by: ctx.userId,
        });
        return { created: row.id };
    }, HTTP_STATUS.CREATED),
    updateSession: handler(async (ctx, activity, b, p) => {
        await requireEdit(ctx, activity, 'sessions');
        const row = await inActivity(Session, activity, p.sid, 'Session');
        await Session.findByIdAndUpdate(row.id, { ...(await sessionFields(ctx, activity, b)), updated_by: ctx.userId });
    }),
    deleteSession: handler(async (ctx, activity, b, p) => {
        await requireEdit(ctx, activity, 'sessions');
        const row = await inActivity(Session, activity, p.sid, 'Session');
        if (await Attendance.exists({ session_id: row.id }) || await Feedback.exists({ session_id: row.id })) {
            throw new AppError('Participants already checked in to or rated this session, so it cannot be deleted.', HTTP_STATUS.CONFLICT);
        }
        const materials = await Material.find({ session_id: row.id });
        await Material.deleteMany({ session_id: row.id });
        await Promise.all(materials.map((m) => removeUpload(m.file_ref)));
        await Document.updateMany({ session_id: row.id }, { session_id: null });
        await OutputSubmission.updateMany({ session_id: row.id }, { session_id: null });
        await Session.findByIdAndDelete(row.id);
    }),

    // POST /sessions/:sid/materials { file: { name, data } }
    addMaterial: handler(async (ctx, activity, b, p) => {
        await requireEdit(ctx, activity, 'materials');
        const session = await inActivity(Session, activity, p.sid, 'Session');
        const file = await store(b.file, 'materials', 'Material');
        const ext = file.file_name.split('.').pop().toLowerCase();
        const kind = { ppt: 'ppt', pptx: 'ppt', pdf: 'pdf', doc: 'word', docx: 'word', jpg: 'image', jpeg: 'image', png: 'image', webp: 'image' }[ext] ?? 'handout';
        await Material.create({
            agency_id: ctx.agencyId, activity_id: activity.id, session_id: session.id, uploaded_by: ctx.userId, title: file.file_name, kind,
            file_ref: file.file_ref, file_name: file.file_name, size_bytes: file.size_bytes, uploaded_at: new Date(),
        });
    }, HTTP_STATUS.CREATED),
    deleteMaterial: handler(async (ctx, activity, b, p) => {
        await requireEdit(ctx, activity, 'materials');
        const row = await inActivity(Material, activity, p.mid, 'Material');
        await Material.findByIdAndDelete(row.id);
        await removeUpload(row.file_ref);
    }),

    /* Staffing: POST /staff { day, userId, role, duty }, PATCH /staff/:sid { role, duty, status } */
    assignStaff: handler(async (ctx, activity, b) => {
        await requireEdit(ctx, activity, 'staffing');
        const date = dateOfDay(activity, b.day);
        const person = (await staffOptions(ctx)).find((o) => o.userId === Number(b.userId));
        if (!person) throw bad('Choose someone from your agency.');
        if ((await Staffing.find({ activity_id: activity.id, user_id: person.userId })).some((s) => isoDate(s.duty_date) === date)) {
            throw new AppError(`${person.name} is already assigned to this day.`, HTTP_STATUS.CONFLICT);
        }
        await Staffing.create({
            agency_id: ctx.agencyId, activity_id: activity.id, user_id: person.userId, role_id: person.roleId, duty_date: date,
            activity_role: oneOf(b.role, ACTIVITY_ROLES, 'role'), duty: text(b.duty, { required: true, label: 'Responsibility' }),
            status: 'Pending', created_by: ctx.userId,
        });
        await Notification.create({
            agency_id: ctx.agencyId, user_id: person.userId, title: 'New assignment',
            body: `You are ${b.role} on ${dayLabel(date)} of ${activity.title}.`, link: `/activities/${activity.id}`,
        });
    }, HTTP_STATUS.CREATED),
    updateStaff: handler(async (ctx, activity, b, p) => {
        const row = await inActivity(Staffing, activity, p.sid, 'Assignment');
        // The person assigned may accept or decline; changing the role or duty is for the committee
        const self = row.user_id === ctx.userId && Object.keys(b).every((k) => k === 'status');
        if (!self) await requireEdit(ctx, activity, 'staffing');
        await Staffing.findByIdAndUpdate(row.id, {
            ...(b.role !== undefined ? { activity_role: oneOf(b.role, ACTIVITY_ROLES, 'role') } : {}),
            ...(b.duty !== undefined ? { duty: text(b.duty, { required: true, label: 'Responsibility' }) } : {}),
            ...(b.status !== undefined ? { status: oneOf(b.status, STAFF_STATUS, 'status') } : {}),
            updated_by: ctx.userId,
        });
    }),
    removeStaff: handler(async (ctx, activity, b, p) => {
        await requireEdit(ctx, activity, 'staffing');
        const row = await inActivity(Staffing, activity, p.sid, 'Assignment');
        await Staffing.findByIdAndDelete(row.id);
    }),

    /* Resources: { type, resource, needed, allocated, unit, status } */
    createResource: handler(async (ctx, activity, b) => {
        await requireEdit(ctx, activity, 'resources');
        await Resource.create({ agency_id: ctx.agencyId, activity_id: activity.id, ...resourceFields(b), created_by: ctx.userId });
    }, HTTP_STATUS.CREATED),
    updateResource: handler(async (ctx, activity, b, p) => {
        await requireEdit(ctx, activity, 'resources');
        const row = await inActivity(Resource, activity, p.rid, 'Resource');
        await Resource.findByIdAndUpdate(row.id, { ...resourceFields(b), updated_by: ctx.userId });
    }),
    deleteResource: handler(async (ctx, activity, b, p) => {
        await requireEdit(ctx, activity, 'resources');
        const row = await inActivity(Resource, activity, p.rid, 'Resource');
        await Resource.findByIdAndDelete(row.id);
    }),

    /* Documents: POST /documents { type, file } */
    uploadDocument: handler(async (ctx, activity, b) => {
        await requireEdit(ctx, activity, 'documents');
        const type = text(b.type, { required: true, label: 'Document type' });
        if (type === ATTENDANCE_SHEET) throw bad('Attach attendance sheets from the Attendance tab.');
        const file = await store(b.file, 'documents', 'Document', DOC_FILES);
        await Document.create({
            agency_id: ctx.agencyId, activity_id: activity.id, doc_type_id: await docTypeId(ctx, type), uploaded_by: ctx.userId,
            file_name: file.file_name, file_ref: file.file_ref, size_bytes: file.size_bytes, uploaded_at: new Date(),
        });
        await audit(ctx, 'document.uploaded', 'document', file.file_name, `Activity: ${activity.title}`);
    }, HTTP_STATUS.CREATED),
    deleteDocument: handler(async (ctx, activity, b, p) => {
        const row = await inActivity(Document, activity, p.did, 'Document');
        await requireEdit(ctx, activity, row.attendance_date ? 'attendance' : 'documents');
        await Document.findByIdAndDelete(row.id);
        await removeUpload(row.file_ref);
        await audit(ctx, 'document.deleted', 'document', row.file_name, `Activity: ${activity.title}`);
    }),

    /* Attendance: paper sheets and check-ins recorded by staff */
    // POST /attendance-sheets { day, covers: 'Whole day' | 'AM' | 'PM' | '<session id>', note, files: [{ name, data }] }
    attachSheets: handler(async (ctx, activity, b) => {
        await requireEdit(ctx, activity, 'attendance');
        const date = dateOfDay(activity, b.day);
        const covers = String(b.covers ?? 'Whole day');
        let sessionId = null;
        let period = null;
        if (covers === 'AM' || covers === 'PM') period = covers;
        else if (covers !== 'Whole day') {
            const s = await inActivity(Session, activity, covers, 'Session');
            if (isoDate(s.session_date) !== date) throw bad('That session is on another day.');
            sessionId = s.id;
        }
        const files = Array.isArray(b.files) ? b.files.slice(0, 10) : [];
        if (!files.length) throw bad('Choose at least one file.');
        const typeId = await docTypeId(ctx, ATTENDANCE_SHEET);
        for (const f of files) {
            const file = await store(f, 'attendance', 'Attendance sheet', DOC_FILES);
            await Document.create({
                agency_id: ctx.agencyId, activity_id: activity.id, session_id: sessionId, doc_type_id: typeId, uploaded_by: ctx.userId,
                file_name: file.file_name, file_ref: file.file_ref, size_bytes: file.size_bytes, attendance_date: date, period,
                note: text(b.note, { max: 255, label: 'Note' }) || null, uploaded_at: new Date(),
            });
        }
    }, HTTP_STATUS.CREATED),

    // POST /attendance { userId, day, point: 'amIn' | 'amOut' | 'pmIn' | 'pmOut' }  - recorded by staff (method "manual")
    recordAttendance: handler(async (ctx, activity, b) => {
        await requireEdit(ctx, activity, 'attendance');
        const date = dateOfDay(activity, b.day);
        const point = oneOf(b.point, ['amIn', 'amOut', 'pmIn', 'pmOut'], 'check point');
        const period = point.startsWith('am') ? 'AM' : 'PM';
        const direction = point.endsWith('In') ? 'in' : 'out';
        if (!(await Registration.exists({ activity_id: activity.id, user_id: toId(b.userId, 'Participant') }))) throw bad('This person is not registered for the activity.');
        const sessions = (await Session.find({ activity_id: activity.id }, { sort: { start_time: 1 } }))
            .filter((s) => isoDate(s.session_date) === date && s.period === period);
        if (!sessions.length) throw bad(`Day ${b.day} has no ${period} session to record attendance for.`);
        const session = direction === 'in' ? sessions[0] : sessions[sessions.length - 1];
        const now = new Date();
        await Attendance.create({
            agency_id: ctx.agencyId, session_id: session.id, user_id: Number(b.userId), recorded_by: ctx.userId, client_id: crypto.randomUUID(),
            direction, method: 'manual', device_created_at: now, server_received_at: now, sync_status: 'synced',
        });
    }, HTTP_STATUS.CREATED),

    /**
     * PUT /feedback-forms { forms: [{ id, day, questions: [{ id, text, type, required, options, criterion }] }] }
     * Replaces the forms. Answers {idMap: { forms: { tempId: id }, questions: { tempId: id } } } for the new ones.
     * A removed question that already has answers is archived, so the answers keep their question.
     */
    saveFeedbackForms: handler(async (ctx, activity, b) => {
        await requireEdit(ctx, activity, 'feedback');
        const forms = Array.isArray(b.forms) ? b.forms.slice(0, 62) : [];
        const existing = await FeedbackQuestion.find({ activity_id: activity.id, archived: false });
        const byId = Object.fromEntries(existing.map((q) => [q.id, q]));
        const idMap = { forms: {}, questions: {} };
        const kept = new Set();
        const dates = [];
        for (const f of forms) {
            const date = dateOfDay(activity, f.day);
            if (dates.includes(date)) throw bad('Each day can have only one feedback form.');
            dates.push(date);
            if (String(f.id) !== date) idMap.forms[f.id] = date;
            const questions = Array.isArray(f.questions) ? f.questions.slice(0, 50) : [];
            for (const [i, q] of questions.entries()) {
                const fields = questionFields(q);
                if (!fields.text) continue; // saved once it has a text
                const current = byId[Number(q.id)];
                if (current) {
                    kept.add(current.id);
                    await FeedbackQuestion.findByIdAndUpdate(current.id, { ...fields, form_date: date, sort_order: i, updated_by: ctx.userId });
                } else {
                    const row = await FeedbackQuestion.create({ agency_id: ctx.agencyId, activity_id: activity.id, ...fields, form_date: date, sort_order: i, archived: false, created_by: ctx.userId });
                    idMap.questions[q.id] = row.id;
                }
            }
        }
        await retireQuestions(existing.filter((q) => !kept.has(q.id)));
        await Activity.findByIdAndUpdate(activity.id, { details: { ...(activity.details ?? {}), feedbackForms: dates.sort() }, updated_by: ctx.userId });
        return { idMap };
    }),

    // POST /reentry/remind  - a notification to everyone whose plan is still pending
    remindReentry: handler(async (ctx, activity) => {
        await requireEdit(ctx, activity, 'reentry');
        const people = await participantsOf(activity);
        const submitted = new Set((await ReentryPlan.find({ activity_id: activity.id, status: 'submitted' })).map((p) => p.user_id));
        const pending = people.filter((p) => !submitted.has(p.userId));
        if (pending.length) {
            await Notification.insertMany(pending.map((p) => ({
                agency_id: ctx.agencyId, user_id: p.userId, title: 'Reentry plan reminder',
                body: `Please submit your reentry plan for ${activity.title} in the UniFyle app.`, link: `/activities/${activity.id}`, created_at: new Date(),
            })));
        }
        return { reminded: pending.length };
    }),

    /* Certificates */
    // PUT /certificates/settings { mode, template, minAttendance, rules: { feedback, reentry, output, auto } }
    saveCertificateSettings: handler(async (ctx, activity, b) => {
        await requireEdit(ctx, activity, 'certificates');
        const current = await certificateSettings(activity);
        const rules = { ...current.rules, ...(b.rules && typeof b.rules === 'object' ? b.rules : {}) };
        const min = b.minAttendance === undefined ? current.minAttendance : Number(b.minAttendance);
        if (!(min >= 0 && min <= 100)) throw bad('Minimum attendance must be between 0 and 100%.');
        const template = b.template === undefined ? current.template : b.template;
        if (template && JSON.stringify(template).length > 3 * 1048576) throw bad('The signature images are too large. Use smaller images.');
        await Activity.findByIdAndUpdate(activity.id, {
            details: {
                ...(activity.details ?? {}),
                certificates: { mode: b.mode === 'manual' ? 'manual' : b.mode === 'auto' ? 'auto' : current.mode, template, autoRelease: !!rules.auto },
            },
            updated_by: ctx.userId,
        });
        const fields = { min_attendance_pct: min, require_feedback: !!rules.feedback, require_reentry_plan: !!rules.reentry, require_output: !!rules.output };
        const rule = await CertificateRule.findOne({ activity_id: activity.id });
        if (rule) await CertificateRule.findByIdAndUpdate(rule.id, { ...fields, updated_by: ctx.userId });
        else await CertificateRule.create({ agency_id: ctx.agencyId, activity_id: activity.id, ...fields, created_by: ctx.userId });
        await releaseAutomatically(ctx, activity.id);
    }),
    // POST /certificates/release { userIds }  - only eligible participants; manual mode needs their file first
    releaseCertificates: handler(async (ctx, activity, b) => {
        await requireEdit(ctx, activity, 'certificates');
        const ws = await loadWorkspace(ctx, activity.id);
        const wanted = new Set((Array.isArray(b.userIds) ? b.userIds : []).map(Number));
        const rows = ws.certificates.rows.filter((r) => wanted.has(r.userId) && r.cert === 'Eligible' && (ws.certificates.mode !== 'manual' || r.file));
        if (!rows.length) throw bad('None of these participants can receive a certificate yet.');
        await release(ctx, activity, rows.map((r) => r.userId));
        return { released: rows.length };
    }),
    // POST /certificates/file { userId, file }  - manual release: the participant's own certificate file
    attachCertificate: handler(async (ctx, activity, b) => {
        await requireEdit(ctx, activity, 'certificates');
        const userId = toId(b.userId, 'Participant');
        if (!(await Registration.exists({ activity_id: activity.id, user_id: userId }))) throw bad('This person is not registered for the activity.');
        const file = await store(b.file, 'certificates', 'Certificate', DOC_FILES);
        const cert = await Certificate.findOne({ activity_id: activity.id, user_id: userId });
        if (cert?.status === 'released') throw bad('This certificate was already released.');
        const agency = await Agency.findById(ctx.agencyId);
        if (cert) {
            await Certificate.findByIdAndUpdate(cert.id, { file_ref: file.file_ref, file_name: file.file_name });
            await removeUpload(cert.file_ref); // the file it replaces
        }
        else await Certificate.create({ agency_id: ctx.agencyId, activity_id: activity.id, user_id: userId, certificate_no: certificateNo(agency, activity.id, userId), file_ref: file.file_ref, file_name: file.file_name, status: 'eligible' });
    }, HTTP_STATUS.CREATED),

    /* Reports: versions of the after-activity report */
    // POST /reports { snapshot, sections: [{ id, title, text }] }  - a new version
    createReport: handler(async (ctx, activity, b) => {
        await requireEdit(ctx, activity, 'report');
        const sections = (Array.isArray(b.sections) ? b.sections : []).filter((s) => SECTION_KEYS.includes(s.id));
        if (!sections.length) throw bad('The draft has no sections.');
        const last = await ActivityReport.find({ activity_id: activity.id }, { sort: { version: -1 }, limit: 1 });
        const report = await ActivityReport.create({
            agency_id: ctx.agencyId, activity_id: activity.id, version: (last[0]?.version ?? 0) + 1, status: 'generated',
            title: `${activity.title}: Activity report`.slice(0, 255), input_snapshot: b.snapshot && typeof b.snapshot === 'object' ? b.snapshot : {},
            model: 'template', generated_at: new Date(), created_by: ctx.userId,
        });
        await ActivityReportSection.insertMany(sections.map((s, i) => ({
            agency_id: ctx.agencyId, report_id: report.id, section_key: s.id, title: text(s.title, { required: true, label: 'Section title' }),
            body: text(s.text, { max: 20000, label: 'Section' }) || '—', is_edited: false, sort_order: i, created_by: ctx.userId,
        })));
        return { created: report.version };
    }, HTTP_STATUS.CREATED),
    // PATCH /reports/:rid { status: 'reviewed' | 'final' }
    setReportStatus: handler(async (ctx, activity, b, p) => {
        await requireEdit(ctx, activity, 'report');
        const report = await inActivity(ActivityReport, activity, p.rid, 'Report');
        if (report.status === 'final') throw bad('This version is final. Start a new version to change it.');
        const status = oneOf(b.status, REPORT_STATUS, 'status');
        await ActivityReport.findByIdAndUpdate(report.id, {
            status,
            ...(status === 'reviewed' ? { reviewed_by: ctx.userId, reviewed_at: new Date() } : {}),
            ...(status === 'final' ? { finalized_by: ctx.userId, finalized_at: new Date(), ...(report.reviewed_by ? {} : { reviewed_by: ctx.userId, reviewed_at: new Date() }) } : {}),
            updated_by: ctx.userId,
        });
        if (status === 'final') await audit(ctx, 'report.finalized', 'activity_report', `${activity.title} v${report.version}`);
    }),
    // PUT /reports/:rid/sections/:key { text, edited }
    saveReportSection: handler(async (ctx, activity, b, p) => {
        await requireEdit(ctx, activity, 'report');
        const report = await inActivity(ActivityReport, activity, p.rid, 'Report');
        if (report.status === 'final') throw bad('This version is final. Start a new version to change it.');
        const section = await ActivityReportSection.findOne({ report_id: report.id, section_key: oneOf(p.key, SECTION_KEYS, 'section') });
        if (!section) throw new AppError('Section not found', HTTP_STATUS.NOT_FOUND);
        await ActivityReportSection.findByIdAndUpdate(section.id, { body: text(b.text, { max: 20000, label: 'Section' }) || '—', is_edited: b.edited !== false, updated_by: ctx.userId });
    }),

    /**
     * GET /files/:kind/:id[?download=1]  - a stored file of this agency (material, document, output, reentry, certificate).
     * Opens in the browser unless download=1.
     */
    getFile: async (request, response, next) => {
        try {
            const ctx = request.agency;
            const KINDS = {
                material: [Material, (r) => r.file_name ?? r.title],
                document: [Document, (r) => r.file_name],
                output: [OutputSubmission, (r) => r.file_name ?? r.title],
                reentry: [ReentryPlan, (r) => r.file_name ?? 'reentry-plan'],
                certificate: [Certificate, (r) => r.file_name ?? 'certificate'],
            };
            const kind = KINDS[request.params.kind];
            if (!kind) throw new AppError('File not found', HTTP_STATUS.NOT_FOUND);
            const [Model, nameOf] = kind;
            const row = await Model.findOne({ id: toId(request.params.fid, 'File'), agency_id: ctx.agencyId });
            if (!row?.file_ref) throw new AppError('File not found', HTTP_STATUS.NOT_FOUND);
            await sendUpload(response, row.file_ref, nameOf(row), { inline: request.query.download !== '1' });
        } catch (error) {
            next(error);
        }
    },
};

function resourceFields(b) {
    const type = b.type === 'Other' ? 'other' : RESOURCE_TYPE[b.type];
    if (!type) throw bad('Choose a valid resource type.');
    const needed = Number(b.needed);
    const allocated = Number(b.allocated);
    if (!(needed > 0) || !(allocated >= 0)) throw bad('Enter how many are needed and how many are allocated.');
    return {
        resource_type: type,
        name: text(b.resource, { required: true, label: 'Resource' }),
        unit: text(b.unit, { max: 50, label: 'Unit' }),
        qty_needed: needed,
        qty_allocated: allocated,
        status: oneOf(b.status, RESOURCE_STATUS, 'status'),
    };
}

/** Removes questions from their form: deleted when nobody answered them, archived (kept for the answers) otherwise. */
async function retireQuestions(questions) {
    if (!questions.length) return;
    const answered = new Set((await FeedbackAnswer.find({ question_id: questions.map((q) => q.id) }, { select: 'question_id' })).map((a) => a.question_id));
    for (const q of questions) {
        if (answered.has(q.id)) await FeedbackQuestion.findByIdAndUpdate(q.id, { archived: true });
        else await FeedbackQuestion.findByIdAndDelete(q.id);
    }
}

async function release(ctx, activity, userIds) {
    const agency = await Agency.findById(ctx.agencyId);
    const now = new Date();
    for (const userId of userIds) {
        const cert = await Certificate.findOne({ activity_id: activity.id, user_id: userId });
        if (cert) await Certificate.findByIdAndUpdate(cert.id, { status: 'released', released_at: now });
        else await Certificate.create({ agency_id: ctx.agencyId, activity_id: activity.id, user_id: userId, certificate_no: certificateNo(agency, activity.id, userId), status: 'released', released_at: now });
        await Notification.create({
            agency_id: ctx.agencyId, user_id: userId, title: 'Certificate released',
            body: `Your certificate for ${activity.title} is ready in the UniFyle app.`, link: `/activities/${activity.id}`,
        });
    }
    await audit(ctx, 'certificate.released', 'activity', activity.title, `${userIds.length} certificate${userIds.length === 1 ? '' : 's'}`);
}

/** Automatic release (template mode with "Release automatically" on): every eligible participant gets theirs. */
async function releaseAutomatically(ctx, activityId) {
    const activity = await Activity.findById(activityId);
    const ws = await loadWorkspace(ctx, activityId);
    const { mode, rules, rows } = ws.certificates;
    if (mode !== 'auto' || !rules.auto) return;
    const ids = rows.filter((r) => r.cert === 'Eligible').map((r) => r.userId);
    if (ids.length) await release(ctx, activity, ids);
}

ActivityWorkspaceController.MODULES = MODULES;
module.exports = ActivityWorkspaceController;
