const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const User = require('../models/userModel');
const Agency = require('../models/agencyModel');
const AgencyRole = require('../models/agencyRoleModel');
const RoleMenu = require('../models/roleMenuModel');
const AgencyMembership = require('../models/agencyMembershipModel');
const ActivityType = require('../models/activityTypeModel');
const DocumentType = require('../models/documentTypeModel');
const BudgetCategory = require('../models/budgetCategoryModel');
const ParticipantCategory = require('../models/participantCategoryModel');
const PartnerAgency = require('../models/partnerAgencyModel');
const PlatformDefaultItem = require('../models/platformDefaultItemModel');
const { SALT } = require('../config/config');
const { HTTP_STATUS } = require('../config/constants');
const { AppError } = require('../middleware/errorHandler');
const { ALL_MENUS, ADMIN_ROLE } = require('./workspace');
const { AGENCY_TYPE_LABEL, PARTNER_TYPE } = require('./labels');

/**
 * Everything a new agency workspace starts with. Used when the Super Admin approves an application,
 * creates an agency directly, and by the seed, so every agency is set up the same way.
 */

/* Built-in roles of every agency and the menus each opens by default (same lists as client/src/lib/menus.js) */
const SYSTEM_ROLES = [
    { name: ADMIN_ROLE, access: 'all_records', menus: ALL_MENUS },
    { name: 'Committee Member', access: 'assigned_activities', menus: ['dashboard', 'calendar', 'activities', 'participants', 'reports', 'messaging', 'about'] },
    { name: 'Resource Person', access: 'assigned_sessions', menus: ['dashboard', 'activities', 'participants', 'reports', 'messaging', 'about'] },
    { name: 'Participant', access: 'assigned_activities', menus: [] },
];

/** Used when the Super Admin has not saved platform defaults yet (same lists as Global settings → New-agency defaults). */
const FALLBACK_DEFAULTS = {
    activity_type: ['Skills Training', 'Extension Activity', 'Seminar', 'Workshop'],
    document_type: ['Proposal', 'Approval memo', 'Program of activities', 'Budget breakdown', 'Receipt'],
    budget_category: ['Venue', 'Meals', 'Materials', 'Transportation', 'Honoraria', 'Supplies', 'Other'],
};
const DEFAULT_PARTICIPANT_CATEGORIES = ['Farmer', 'Farmer cooperative or association member', 'LGU or government staff', 'Student', 'Partner organization staff', 'Other'];
const DEFAULT_BRAND_COLOR = '#2563d9';

/** Temporary password: 12 characters without look-alikes (no 0/O, 1/l/I). */
function tempPassword() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
    return Array.from({ length: 12 }, () => chars[crypto.randomInt(chars.length)]).join('');
}

/** Returns the row matching `filter`, or creates it with `filter` + `data`. */
async function findOrCreate(Model, filter, data = {}) {
    const existing = await Model.findOne(filter);
    if (existing) return existing;
    return Model.create({ ...filter, ...data });
}

/** The platform's default lists for new agencies, by kind. */
async function platformDefaults() {
    const rows = await PlatformDefaultItem.find({}, { sort: { sort_order: 1, id: 1 } });
    const lists = {};
    for (const kind of Object.keys(FALLBACK_DEFAULTS)) {
        const saved = rows.filter((r) => r.kind === kind).map((r) => r.name);
        lists[kind] = saved.length ? saved : FALLBACK_DEFAULTS[kind];
    }
    return lists;
}

/**
 * Creates an agency (or finds it by short name) with its built-in roles, default menus, lookup lists
 * and its own entry in the partner directory. Returns { agency, roles: { 'Agency Administrator': role, ... } }.
 *
 * `fields` uses database names: name, short_name, type ('government' | ...), region, and optionally
 * contact_email, brand_color, mission, vision, mandate, values.
 */
async function provisionAgency(fields, actorId) {
    const shortName = String(fields.short_name ?? '').trim().toUpperCase();
    let agency = await Agency.findOne({ short_name: shortName });
    if (!agency) {
        if (await Agency.exists({ name: String(fields.name).trim() })) {
            throw new AppError('An agency with this name already exists.', HTTP_STATUS.CONFLICT);
        }
        agency = await Agency.create({
            brand_color: DEFAULT_BRAND_COLOR,
            status: 'active',
            ...fields,
            short_name: shortName,
            created_by: actorId,
        });
    }
    const base = { agency_id: agency.id };
    const by = { created_by: actorId };

    const roles = {};
    for (const r of SYSTEM_ROLES) {
        const role = await findOrCreate(AgencyRole, { ...base, name: r.name }, { data_access: r.access, is_system: true, ...by });
        roles[r.name] = role;
        for (const menu of r.menus) await findOrCreate(RoleMenu, { role_id: role.id, menu_key: menu }, { ...base, ...by });
    }

    const defaults = await platformDefaults();
    for (const name of defaults.activity_type) await findOrCreate(ActivityType, { ...base, name }, by);
    for (const name of defaults.document_type) await findOrCreate(DocumentType, { ...base, name }, by);
    for (const name of defaults.budget_category) await findOrCreate(BudgetCategory, { ...base, name }, by);
    for (const name of DEFAULT_PARTICIPANT_CATEGORIES) await findOrCreate(ParticipantCategory, { ...base, name }, by);

    // The agency itself, so it can be picked as the Implementing partner of its own activities
    await findOrCreate(PartnerAgency, { ...base, name: agency.name }, {
        type: PARTNER_TYPE[AGENCY_TYPE_LABEL[agency.type]] ?? 'government_agency',
        is_self: true,
        ...by,
    });

    return { agency, roles };
}

/**
 * Makes `person` an Agency Administrator of `agency`. A new account gets a temporary password (returned once,
 * and changed at first sign-in); someone who already has an account keeps theirs.
 * `person` = { email, first_name, middle_name, last_name, contact }. `password` sets a known password (seed only).
 * Returns { user, tempPassword }.
 */
async function addAdministrator(agency, adminRole, person, actorId, { password } = {}) {
    const email = String(person.email).trim().toLowerCase();
    let user = await User.findByEmail(email);
    let temp = null;

    if (user?.is_super_admin) throw new AppError('This email belongs to a platform account.', HTTP_STATUS.CONFLICT);
    if (!user) {
        temp = password ? null : tempPassword();
        user = await User.create({
            email,
            password: await bcrypt.hash(password ?? temp, SALT),
            first_name: person.first_name,
            middle_name: person.middle_name || null,
            last_name: person.last_name,
            contact: person.contact || null,
            status: 'active',
            is_super_admin: false,
            must_reset_password: !password,
        });
    }

    const membership = await AgencyMembership.findOne({ agency_id: agency.id, user_id: user.id });
    if (!membership) {
        await AgencyMembership.create({
            agency_id: agency.id, user_id: user.id, role_id: adminRole.id, status: 'active', joined_at: new Date(), created_by: actorId,
        });
    } else if (membership.role_id !== adminRole.id || membership.status !== 'active') {
        await AgencyMembership.findByIdAndUpdate(membership.id, { role_id: adminRole.id, status: 'active', updated_by: actorId });
    }
    return { user, tempPassword: temp };
}

module.exports = {
    SYSTEM_ROLES, FALLBACK_DEFAULTS, DEFAULT_PARTICIPANT_CATEGORIES, DEFAULT_BRAND_COLOR,
    tempPassword, findOrCreate, platformDefaults, provisionAgency, addAdministrator,
};
