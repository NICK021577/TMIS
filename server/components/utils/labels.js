/**
 * The web console shows readable labels ("Government Agency", "Under review"); the database stores short codes.
 * Every translation between the two lives here so the controllers and the seed agree.
 */

const invert = (map) => Object.fromEntries(Object.entries(map).map(([k, v]) => [v, k]));

/** Organization type label (client/src/lib/verification.js ORG_TYPES) -> agency.type */
const AGENCY_TYPE = {
    'Government Agency': 'government',
    'Educational Institution': 'academic',
    'Private Company': 'private',
    'NGO / Cooperative / Association': 'non_profit',
};
const AGENCY_TYPE_LABEL = invert(AGENCY_TYPE);

/** Organization type label -> partner_agency.type */
const PARTNER_TYPE = {
    'Government Agency': 'government_agency',
    'Educational Institution': 'educational_institution',
    'Private Company': 'private_company',
    'NGO / Cooperative / Association': 'ngo_cooperative_association',
};
const PARTNER_TYPE_LABEL = invert(PARTNER_TYPE);

/** Application status label -> agency_application.status */
const APPLICATION_STATUS = {
    Pending: 'pending',
    'Under review': 'under_review',
    'Needs info': 'needs_info',
    Approved: 'approved',
    Rejected: 'rejected',
};
const APPLICATION_STATUS_LABEL = invert(APPLICATION_STATUS);
const OPEN_APPLICATION = ['pending', 'under_review', 'needs_info'];

/** Document slot of the registration form (client/src/lib/verification.js docSlots) -> application_document.doc_kind */
const DOC_SLOT = {
    authority: 'auth_letter',
    entity: 'entity_proof',
    validId: 'valid_id',
    moa: 'moa',
};
const DOC_SLOT_ID = invert(DOC_SLOT);

/** Activity status label -> activity.status */
const ACTIVITY_STATUS = {
    Draft: 'draft',
    Upcoming: 'upcoming',
    Ongoing: 'ongoing',
    Completed: 'completed',
    Cancelled: 'cancelled',
};
const ACTIVITY_STATUS_LABEL = invert(ACTIVITY_STATUS);

/** Partner role in an activity label -> activity_partner.role */
const PARTNER_ROLE = {
    Implementing: 'implementing',
    Funding: 'funding',
    Collaborating: 'collaborating',
    Participating: 'participating',
};
const PARTNER_ROLE_LABEL = invert(PARTNER_ROLE);

/** Resource type label -> resource.resource_type */
const RESOURCE_TYPE = { People: 'people', Venue: 'venue', Tools: 'tools', Inputs: 'inputs' };
const RESOURCE_TYPE_LABEL = invert(RESOURCE_TYPE);

/** Membership status -> the label the console shows */
const MEMBERSHIP_STATUS_LABEL = { invited: 'Invited', pending: 'Pending', active: 'Active', suspended: 'Suspended' };

/** Looks a label up, or refuses the request with a readable message. */
function codeOf(map, label, what) {
    const code = map[label];
    if (!code) {
        const err = new Error(`Choose a valid ${what}.`);
        err.statusCode = 400;
        throw err;
    }
    return code;
}

module.exports = {
    AGENCY_TYPE, AGENCY_TYPE_LABEL,
    PARTNER_TYPE, PARTNER_TYPE_LABEL,
    APPLICATION_STATUS, APPLICATION_STATUS_LABEL, OPEN_APPLICATION,
    DOC_SLOT, DOC_SLOT_ID,
    ACTIVITY_STATUS, ACTIVITY_STATUS_LABEL,
    PARTNER_ROLE, PARTNER_ROLE_LABEL,
    RESOURCE_TYPE, RESOURCE_TYPE_LABEL,
    MEMBERSHIP_STATUS_LABEL,
    codeOf,
};
