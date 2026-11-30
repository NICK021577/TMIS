const bcrypt = require('bcryptjs');
const User = require('../models/userModel');
const UserSession = require('../models/userSessionModel');
const Agency = require('../models/agencyModel');
const AgencyApplication = require('../models/agencyApplicationModel');
const ApplicationDocument = require('../models/applicationDocumentModel');
const AgencyRole = require('../models/agencyRoleModel');
const AgencyMembership = require('../models/agencyMembershipModel');
const MembershipMenu = require('../models/membershipMenuModel');
const Activity = require('../models/activityModel');
const AuditLog = require('../models/auditLogModel');
const PlatformDefaultItem = require('../models/platformDefaultItemModel');
const { HTTP_STATUS } = require('../config/constants');
const { SALT } = require('../config/config');
const { AppError } = require('../middleware/errorHandler');
const { ADMIN_ROLE, PARTICIPANT_ROLE } = require('../utils/workspace');
const { AGENCY_TYPE, AGENCY_TYPE_LABEL, APPLICATION_STATUS, APPLICATION_STATUS_LABEL, DOC_SLOT_ID, MEMBERSHIP_STATUS_LABEL, codeOf } = require('../utils/labels');
const { isoDate, stamp, relativeDay, fullName } = require('../utils/format');
const { formatSize, sendUpload } = require('../utils/files');
const { provisionAgency, addAdministrator, tempPassword, platformDefaults } = require('../utils/provision');
const { getSettings, saveSetting, SETTING_KEYS } = require('../utils/platformSettings');
const { reference, requiredSlots } = require('./publicController');

/**
 * Platform console (Super Admin): agency applications, agencies, accounts, audit log and global settings.
 * Every handler runs after `authentication` + `authorization('Super Admin')`.
 */

const byKey = (rows, key) => rows.reduce((map, row) => {
    (map[row[key]] ??= []).push(row);
    return map;
}, {});

function toId(value, message = 'Not found') {
    const id = Number(value);
    if (!Number.isInteger(id) || id <= 0) throw new AppError(message, HTTP_STATUS.NOT_FOUND);
    return id;
}

/** Platform actions are written as readable sentences; agency actions use codes such as 'role.created'. */
function audit(actorId, action, targetType, targetLabel, detail, agencyId = null) {
    return AuditLog.create({
        agency_id: agencyId,
        action,
        target_type: targetType,
        target_label: targetLabel,
        detail: detail ?? null,
        created_by: actorId,
    });
}
const readableAction = (action) => (/^[a-z_]+\.[a-z_]+$/.test(action)
    ? action.replace('.', ' ').replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())
    : action);

/* ── views (shaped like the console's former mock data, client/src/data/platformData.js) ── */

async function loadApplications() {
    const apps = await AgencyApplication.find({}, { sort: { submitted_at: -1 } });
    const docsByApp = byKey(apps.length ? await ApplicationDocument.find({ application_id: apps.map((a) => a.id) }) : [], 'application_id');
    return apps.map((a) => ({
        id: a.id,
        reference: reference(a),
        agency: a.agency_name,
        acronym: a.acronym,
        type: a.agency_type,
        region: a.region,
        firstName: a.contact_first_name,
        middleName: a.contact_middle_name ?? '',
        lastName: a.contact_last_name,
        email: a.contact_email,
        phone: a.contact_phone,
        docs: (docsByApp[a.id] ?? []).map((d) => ({
            id: DOC_SLOT_ID[d.doc_kind], docId: d.id, kind: d.doc_label ?? '', file: d.file_name, size: formatSize(d.size_bytes),
        })),
        submitted: isoDate(a.submitted_at),
        status: APPLICATION_STATUS_LABEL[a.status],
        reason: a.reason ?? undefined,
    }));
}

async function loadAgencies() {
    const agencies = await Agency.find({}, { sort: { created_at: 1 } });
    const adminRoles = await AgencyRole.find({ name: ADMIN_ROLE });
    const memberships = await AgencyMembership.find({ role_id: adminRoles.map((r) => r.id).concat(0), status: 'active' }, { sort: { joined_at: 1 } });
    const admins = memberships.length ? await User.find({ id: [...new Set(memberships.map((m) => m.user_id))] }) : [];
    const userById = Object.fromEntries(admins.map((u) => [u.id, u]));
    const participantRoles = await AgencyRole.find({ name: PARTICIPANT_ROLE });
    const participants = byKey(await AgencyMembership.find({ role_id: participantRoles.map((r) => r.id).concat(0) }), 'agency_id');
    const activities = byKey(await Activity.find({}, { select: 'agency_id' }), 'agency_id');

    return agencies.map((a) => {
        const admin = memberships.find((m) => m.agency_id === a.id);
        const nActivities = (activities[a.id] ?? []).length;
        const nParticipants = (participants[a.id] ?? []).length;
        return {
            id: a.short_name,
            dbId: a.id,
            name: a.name,
            type: AGENCY_TYPE_LABEL[a.type] ?? a.type,
            region: a.region,
            created: isoDate(a.created_at),
            admin: admin ? fullName(userById[admin.user_id]) : 'Not assigned',
            usage: nActivities || nParticipants ? `${nActivities} activities · ${nParticipants} participants` : 'New workspace',
            suspended: a.status === 'suspended',
        };
    });
}

async function loadAccounts() {
    const users = await User.find({ is_super_admin: false }, { sort: { created_at: 1 } });
    const memberships = byKey(await AgencyMembership.find({}, { sort: { joined_at: 1 } }), 'user_id');
    const roles = Object.fromEntries((await AgencyRole.find()).map((r) => [r.id, r]));
    const agencies = Object.fromEntries((await Agency.find({}, { select: 'short_name' })).map((a) => [a.id, a.short_name]));

    return users.map((u) => ({
        id: u.id,
        name: fullName(u),
        email: u.email,
        status: u.status === 'suspended' ? 'Suspended' : 'Active',
        lastSignIn: relativeDay(u.last_sign_in_at),
        memberships: (memberships[u.id] ?? []).filter((m) => agencies[m.agency_id]).map((m) => ({
            id: m.id,
            agency: agencies[m.agency_id],
            role: roles[m.role_id]?.name ?? '—',
            joined: isoDate(m.joined_at),
            status: m.status === 'active' && !u.last_sign_in_at ? 'Invited' : MEMBERSHIP_STATUS_LABEL[m.status],
        })),
    }));
}

async function loadAdmins() {
    const admins = await User.find({ is_super_admin: true }, { sort: { created_at: 1 } });
    return admins.map((u) => ({
        id: u.id, name: fullName(u), email: u.email, role: 'Super Administrator',
        lastSignIn: relativeDay(u.last_sign_in_at), status: u.status === 'suspended' ? 'Suspended' : 'Active',
    }));
}

async function loadAudit() {
    const rows = await AuditLog.find({}, { sort: { created_at: -1, id: -1 }, limit: 500 });
    const people = rows.length ? await User.find({ id: [...new Set(rows.map((r) => r.created_by))] }) : [];
    const who = Object.fromEntries(people.map((u) => [u.id, u.is_super_admin ? 'Super Administrator' : fullName(u)]));
    const agencies = Object.fromEntries((await Agency.find({}, { select: 'short_name' })).map((a) => [a.id, a.short_name]));
    return rows.map((r) => ({
        id: r.id,
        who: who[r.created_by] ?? 'Unknown',
        action: readableAction(r.action),
        target: r.agency_id && agencies[r.agency_id] && !r.target_label.includes(agencies[r.agency_id])
            ? `${r.target_label} (${agencies[r.agency_id]})` : r.target_label,
        detail: r.detail ?? '',
        at: stamp(r.created_at),
    }));
}

async function loadSettings() {
    const settings = await getSettings();
    const lists = await platformDefaults();
    return {
        ...settings,
        activityTypes: lists.activity_type,
        documentTypes: lists.document_type,
        budgetCategories: lists.budget_category,
    };
}

async function loadState() {
    const [applications, agencies, accounts, admins, audit, settings] = await Promise.all([
        loadApplications(), loadAgencies(), loadAccounts(), loadAdmins(), loadAudit(), loadSettings(),
    ]);
    return { applications, agencies, accounts, admins, audit, settings };
}

/* ── handlers ─────────────────────────────────────────────────────────── */

const LIST_KIND = { activityTypes: 'activity_type', documentTypes: 'document_type', budgetCategories: 'budget_category' };

const PlatformController = {

    // GET /api/platform/state  -> everything the platform console shows
    getState: async (request, response, next) => {
        try {
            response.status(HTTP_STATUS.OK).json(await loadState());
        } catch (error) {
            next(error);
        }
    },

    /**
     * PATCH /api/platform/applications/:id  { status: 'Approved' | 'Rejected' | 'Needs info' | 'Under review', reason }
     * Approving creates the agency workspace and makes the contact person its first Agency Administrator.
     * Returns the new state, and for a new account { credentials: { email, password } } (shown once).
     */
    decideApplication: async (request, response, next) => {
        try {
            const actorId = request.user.id;
            const app = await AgencyApplication.findById(toId(request.params.id, 'Application not found'));
            if (!app) throw new AppError('Application not found', HTTP_STATUS.NOT_FOUND);
            if (['approved', 'rejected'].includes(app.status)) throw new AppError('This application was already decided.', HTTP_STATUS.CONFLICT);

            const status = codeOf(APPLICATION_STATUS, request.body?.status, 'decision');
            const reason = String(request.body?.reason ?? '').trim() || null;
            if (status === 'pending') throw new AppError('Choose a decision.', HTTP_STATUS.BAD_REQUEST);
            if (status === 'rejected' && !reason) throw new AppError('Give a reason for the rejection.', HTTP_STATUS.BAD_REQUEST);

            let credentials = null;
            let agencyId = null;
            if (status === 'approved') {
                const docs = await ApplicationDocument.find({ application_id: app.id });
                const have = new Set(docs.map((d) => DOC_SLOT_ID[d.doc_kind]));
                if (requiredSlots(app.agency_type, app.contact_email).some((s) => !have.has(s))) {
                    throw new AppError('A required document is missing. Request more information instead.', HTTP_STATUS.CONFLICT);
                }
                if (await Agency.exists({ short_name: app.acronym.toUpperCase() })) {
                    throw new AppError(`An agency with the acronym ${app.acronym.toUpperCase()} already exists.`, HTTP_STATUS.CONFLICT);
                }

                const { agency, roles } = await provisionAgency({
                    name: app.agency_name,
                    short_name: app.acronym,
                    type: AGENCY_TYPE[app.agency_type] ?? 'government',
                    region: app.region,
                    contact_email: app.contact_email,
                }, actorId);
                agencyId = agency.id;

                const { tempPassword: password } = await addAdministrator(agency, roles[ADMIN_ROLE], {
                    email: app.contact_email,
                    first_name: app.contact_first_name,
                    middle_name: app.contact_middle_name,
                    last_name: app.contact_last_name,
                    contact: app.contact_phone,
                }, actorId);
                if (password) credentials = { email: app.contact_email, password };
            }

            await AgencyApplication.findByIdAndUpdate(app.id, {
                status,
                reason: status === 'approved' || status === 'under_review' ? app.reason ?? null : reason ?? app.reason ?? null,
                reviewed_by: actorId,
                reviewed_at: new Date(),
                ...(agencyId ? { agency_id: agencyId } : {}),
            });
            const verb = { approved: 'Approved application', rejected: 'Rejected application', needs_info: 'Requested info on application', under_review: 'Started review of application' }[status];
            await audit(actorId, verb, 'agency_application', app.agency_name, reason, agencyId);

            response.status(HTTP_STATUS.OK).json({ ...(await loadState()), credentials });
        } catch (error) {
            next(error);
        }
    },

    // GET /api/platform/applications/:id/documents/:docId?inline=1
    getApplicationDocument: async (request, response, next) => {
        try {
            const doc = await ApplicationDocument.findOne({
                id: toId(request.params.docId, 'Document not found'),
                application_id: toId(request.params.id, 'Document not found'),
            });
            if (!doc) throw new AppError('Document not found', HTTP_STATUS.NOT_FOUND);
            await sendUpload(response, doc.file_ref, doc.file_name, { inline: request.query.inline === '1' });
        } catch (error) {
            next(error);
        }
    },

    // POST /api/platform/agencies  { name, acronym, type: 'Government Agency' | ..., region }  - a pilot agency without an application
    createAgency: async (request, response, next) => {
        try {
            const actorId = request.user.id;
            const name = String(request.body?.name ?? '').trim();
            const acronym = String(request.body?.acronym ?? '').trim().toUpperCase();
            const region = String(request.body?.region ?? '').trim();
            if (!name || name.length > 255) throw new AppError('Enter the agency name.', HTTP_STATUS.BAD_REQUEST);
            if (!acronym || acronym.length > 32) throw new AppError('Enter the acronym.', HTTP_STATUS.BAD_REQUEST);
            if (!region) throw new AppError('Choose the region.', HTTP_STATUS.BAD_REQUEST);
            const type = codeOf(AGENCY_TYPE, request.body?.type, 'agency type');
            if (await Agency.exists({ short_name: acronym })) throw new AppError(`An agency with the acronym ${acronym} already exists.`, HTTP_STATUS.CONFLICT);

            await provisionAgency({ name, short_name: acronym, type, region }, actorId);
            await audit(actorId, 'Created agency directly', 'agency', name);

            response.status(HTTP_STATUS.CREATED).json(await loadState());
        } catch (error) {
            next(error);
        }
    },

    // PATCH /api/platform/agencies/:id  { status: 'active' | 'suspended' }   (:id is the database id)
    updateAgency: async (request, response, next) => {
        try {
            const actorId = request.user.id;
            const agency = await Agency.findById(toId(request.params.id, 'Agency not found'));
            if (!agency) throw new AppError('Agency not found', HTTP_STATUS.NOT_FOUND);
            const status = request.body?.status;
            if (!['active', 'suspended'].includes(status)) throw new AppError('Unknown status.', HTTP_STATUS.BAD_REQUEST);

            if (status !== agency.status) {
                await Agency.findByIdAndUpdate(agency.id, { status, updated_by: actorId });
                await audit(actorId, status === 'suspended' ? 'Suspended agency' : 'Reactivated agency', 'agency', agency.name, null, agency.id);
            }
            response.status(HTTP_STATUS.OK).json(await loadState());
        } catch (error) {
            next(error);
        }
    },

    // PATCH /api/platform/users/:id  { status: 'active' | 'suspended' }
    updateAccount: async (request, response, next) => {
        try {
            const actorId = request.user.id;
            const user = await User.findById(toId(request.params.id, 'Account not found'));
            if (!user || user.is_super_admin) throw new AppError('Account not found', HTTP_STATUS.NOT_FOUND);
            const status = request.body?.status;
            if (!['active', 'suspended'].includes(status)) throw new AppError('Unknown status.', HTTP_STATUS.BAD_REQUEST);

            if (status !== user.status) {
                await User.findByIdAndUpdate(user.id, { status });
                await audit(actorId, status === 'suspended' ? 'Suspended account' : 'Reactivated account', 'user', fullName(user) || user.email);
            }
            response.status(HTTP_STATUS.OK).json(await loadState());
        } catch (error) {
            next(error);
        }
    },

    // POST /api/platform/users/:id/reset-password  -> { credentials: { email, password } } (shown once)
    resetPassword: async (request, response, next) => {
        try {
            const actorId = request.user.id;
            const user = await User.findById(toId(request.params.id, 'Account not found'));
            if (!user || user.is_super_admin) throw new AppError('Account not found', HTTP_STATUS.NOT_FOUND);

            const password = tempPassword();
            await User.findByIdAndUpdate(user.id, { password: await bcrypt.hash(password, SALT), must_reset_password: true });
            // whoever is signed in with the old password is signed out
            await UserSession.updateMany({ user_id: user.id, revoked_at: null }, { revoked_at: new Date() });
            await audit(actorId, 'Reset password', 'user', fullName(user) || user.email);

            response.status(HTTP_STATUS.OK).json({ ...(await loadState()), credentials: { email: user.email, password } });
        } catch (error) {
            next(error);
        }
    },

    // PATCH /api/platform/memberships/:id  { status: 'active' | 'suspended' }
    updateMembership: async (request, response, next) => {
        try {
            const actorId = request.user.id;
            const membership = await AgencyMembership.findById(toId(request.params.id, 'Membership not found'));
            if (!membership) throw new AppError('Membership not found', HTTP_STATUS.NOT_FOUND);
            const status = request.body?.status;
            if (!['active', 'suspended'].includes(status)) throw new AppError('Unknown status.', HTTP_STATUS.BAD_REQUEST);

            const [user, agency] = await Promise.all([User.findById(membership.user_id), Agency.findById(membership.agency_id)]);
            if (status === 'suspended' && (await isLastAdmin(membership))) {
                throw new AppError(`${agency.short_name} needs at least one active Agency Administrator.`, HTTP_STATUS.CONFLICT);
            }
            await AgencyMembership.findByIdAndUpdate(membership.id, { status, updated_by: actorId });
            await audit(actorId, status === 'suspended' ? `Suspended access to ${agency.short_name}` : `Restored access to ${agency.short_name}`,
                'user', fullName(user) || user.email, null, agency.id);

            response.status(HTTP_STATUS.OK).json(await loadState());
        } catch (error) {
            next(error);
        }
    },

    // DELETE /api/platform/memberships/:id  - removes the person from that agency; the account is kept
    removeMembership: async (request, response, next) => {
        try {
            const actorId = request.user.id;
            const membership = await AgencyMembership.findById(toId(request.params.id, 'Membership not found'));
            if (!membership) throw new AppError('Membership not found', HTTP_STATUS.NOT_FOUND);
            const [user, agency] = await Promise.all([User.findById(membership.user_id), Agency.findById(membership.agency_id)]);
            if (await isLastAdmin(membership)) {
                throw new AppError(`${agency.short_name} needs at least one active Agency Administrator.`, HTTP_STATUS.CONFLICT);
            }

            await MembershipMenu.deleteMany({ membership_id: membership.id });
            await AgencyMembership.findByIdAndDelete(membership.id);
            await audit(actorId, `Removed from ${agency.short_name}`, 'user', fullName(user) || user.email, null, agency.id);

            response.status(HTTP_STATUS.OK).json(await loadState());
        } catch (error) {
            next(error);
        }
    },

    /**
     * PUT /api/platform/settings  { patch: { emails: {...} } , what: 'Email templates' }
     * Keys: certificate, registration, emails, security, and the new-agency lists activityTypes, documentTypes, budgetCategories.
     */
    updateSettings: async (request, response, next) => {
        try {
            const actorId = request.user.id;
            const patch = request.body?.patch;
            if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new AppError('Nothing to save.', HTTP_STATUS.BAD_REQUEST);
            const keys = Object.keys(patch);
            if (!keys.length || keys.some((k) => !SETTING_KEYS.includes(k) && !LIST_KIND[k])) throw new AppError('Unknown setting.', HTTP_STATUS.BAD_REQUEST);

            for (const key of keys) {
                if (LIST_KIND[key]) {
                    const names = [...new Set((Array.isArray(patch[key]) ? patch[key] : []).map((n) => String(n).trim()).filter(Boolean))];
                    if (!names.length) throw new AppError('Keep at least one item in the list.', HTTP_STATUS.BAD_REQUEST);
                    await PlatformDefaultItem.deleteMany({ kind: LIST_KIND[key] });
                    await PlatformDefaultItem.insertMany(names.map((name, i) => ({ kind: LIST_KIND[key], name, sort_order: i, created_by: actorId })));
                } else {
                    if (!patch[key] || typeof patch[key] !== 'object') throw new AppError('Unknown setting.', HTTP_STATUS.BAD_REQUEST);
                    await saveSetting(key, patch[key], actorId);
                }
            }
            await audit(actorId, 'Updated global settings', 'platform_setting', String(request.body?.what ?? keys.join(', ')).slice(0, 255));

            response.status(HTTP_STATUS.OK).json(await loadState());
        } catch (error) {
            next(error);
        }
    },
};

/** True when this membership is the only active Agency Administrator left in its agency. */
async function isLastAdmin(membership) {
    const role = await AgencyRole.findById(membership.role_id);
    if (role?.name !== ADMIN_ROLE || membership.status !== 'active') return false;
    const active = await AgencyMembership.countDocuments({ agency_id: membership.agency_id, role_id: role.id, status: 'active' });
    return active <= 1;
}

module.exports = PlatformController;
