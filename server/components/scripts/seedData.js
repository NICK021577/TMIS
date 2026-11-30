/**
 * Starter data for `npm run db:seed`, ported from the web console's former dummy data
 * (client/src/data/mockData.js, platformData.js and workspaceData.js).
 *
 * Development accounts only. Change these passwords, or delete the accounts, before real use.
 */

/* ── accounts ─────────────────────────────────────────────────────────── */
const SUPER_ADMIN = { email: 'superadmin@gmail.com', password: '12345678', first: 'Elena', last: 'Cruz' };

/** Agency staff. `memberships`: [agency short name, role, joined, status]. */
const DEMO_PASSWORD = 'Unifyle-Demo-2026';
const STAFF = [
    { email: 'alexis.ramos@prri.gov.ph', password: 'Prri-Admin-2026', first: 'Alexis', last: 'Ramos', memberships: [['PRRI', 'Agency Administrator', '2025-01-06']] },
    { email: 'm.flores@prri.gov.ph', password: 'Prri-Committee-2026', first: 'Marissa', last: 'Flores', memberships: [['PRRI', 'Committee Member', '2025-01-20']] },
    { email: 'a.lucero@prri.gov.ph', first: 'Ana', last: 'Lucero', memberships: [['PRRI', 'Resource Person', '2025-01-20'], ['DA-BAR', 'Committee Member', '2025-03-04']] },
    { email: 'l.castor@prri.gov.ph', first: 'Leonilo', last: 'Castor', memberships: [['PRRI', 'Resource Person', '2025-06-12', 'invited']] },
    { email: 'jmacaraeg@catc.gov.ph', first: 'Jose', last: 'Macaraeg', memberships: [['CATC', 'Agency Administrator', '2025-05-23']] },
    { email: 'rina.mercado@dabar.gov.ph', first: 'Rina', last: 'Mercado', memberships: [['DA-BAR', 'Agency Administrator', '2025-02-11'], ['CATC', 'Resource Person', '2025-06-01']] },
];

/* ── agencies ─────────────────────────────────────────────────────────── */
const AGENCIES = [
    {
        name: 'Philippine Rubber Research Institute',
        short_name: 'PRRI',
        type: 'government',
        region: 'Region IX',
        brand_color: '#2f5fcc',
        mission: 'To generate and promote rubber technologies that raise farmer incomes and build a competitive, sustainable rubber industry.',
        vision: 'A globally competitive Philippine rubber industry with empowered, prosperous rubber farming communities.',
        mandate: 'PRRI conducts research, development and extension for the rubber industry, and trains farmers, LGU staff and partner organizations nationwide.',
        description: 'Research, training, and extension programs supporting agricultural communities and partner organizations.',
        values: ['Excellence', 'Integrity', 'Service to farmers', 'Innovation', 'Sustainability'],
        contact_email: 'info@prri.gov.ph',
        created: '2025-01-06',
    },
    { name: 'Bureau of Agricultural Research', short_name: 'DA-BAR', type: 'government', region: 'NCR', created: '2025-02-11' },
    { name: 'Cotabato Agri-Training Center', short_name: 'CATC', type: 'government', region: 'Region XII', created: '2025-05-23' },
];

/* ── agency applications (Super Admin → Applications) ────────────────── */
const doc = (slot, kind, file, kb) => ({ slot, kind, file, size: kb * 1024 });
const APPLICATIONS = [
    { agency: 'Mindanao Abaca Development Office', acronym: 'MADO', type: 'Government Agency', region: 'Region XI', first: 'Ramon', middle: 'Dela Cruz', last: 'Iligan', email: 'r.iligan@mado.gov.ph', phone: '09175550142',
        docs: [doc('authority', 'Endorsement letter', 'MADO_Endorsement_Letter.pdf', 410), doc('validId', 'Official agency / employee ID', 'MADO_Contact_ID.jpg', 615), doc('moa', 'Memorandum of Agreement', 'MADO_MOA_signed.pdf', 1126)],
        submitted: '2025-06-12', status: 'pending' },
    { agency: 'Western Visayas Coconut Institute', acronym: 'WVCI', type: 'Educational Institution', region: 'Region VI', first: 'Lea', last: 'Gonzales', email: 'lgonzales@wvci.edu.ph', phone: '09285550177',
        docs: [doc('authority', 'Designation letter', 'WVCI_Designation_Letter.pdf', 307), doc('validId', 'Philippine government-issued ID', 'WVCI_Contact_ID.jpg', 512)],
        submitted: '2025-06-09', status: 'under_review' },
    { agency: 'Bukidnon Cacao Growers Federation', acronym: 'BCGF', type: 'NGO / Cooperative / Association', region: 'Region X', first: 'Ana', middle: 'Reyes', last: 'Pelayo', email: 'ana@bcgf.org', phone: '09395550108',
        docs: [doc('authority', 'Board resolution', 'BCGF_Board_Resolution.pdf', 410), doc('entity', 'SEC non-stock registration', 'BCGF_SEC_Registration.pdf', 1229)],
        submitted: '2025-06-03', status: 'needs_info', reason: 'Valid ID of the contact person is missing. Please upload it.' },
    { agency: 'Cotabato Agri-Training Center', acronym: 'CATC', type: 'Government Agency', region: 'Region XII', first: 'Jose', last: 'Macaraeg', email: 'jmacaraeg@catc.gov.ph', phone: '09175550163',
        docs: [doc('authority', 'Office order', 'CATC_Office_Order.pdf', 410), doc('validId', 'Official agency / employee ID', 'CATC_Contact_ID.jpg', 615), doc('moa', 'Memorandum of Agreement', 'CATC_MOA_signed.pdf', 1126)],
        submitted: '2025-05-21', status: 'approved', reviewed: '2025-05-23' },
];

/* ── PRRI workspace ───────────────────────────────────────────────────── */
const PARTNERS = [
    { name: 'DA Region IX', type: 'government_agency' },
    { name: 'Zamboanga Sibugay LGU', type: 'government_agency' },
    { name: 'Rubber Growers Association', type: 'ngo_cooperative_association' },
];
const FUNDING = [
    { name: 'GAA 2025' },
    { name: 'Agency Fund' },
    { name: 'Partner Grant', partner: 'DA Region IX' },
];
const ANNUAL_BUDGET = { year: 2025, amount: 600000 };

/** `key` links budget lines and registrations to an activity. */
const ACTIVITIES = [
    { key: 1, agency: 'PRRI', title: 'Rubber Production and Tapping Technology', type: 'Skills Training', start: '2025-06-17', end: '2025-06-19', venue: 'PRRI Training Center, Zamboanga Sibugay', status: 'upcoming', capacity: 50, funding: 'GAA 2025', public: true, full: true },
    { key: 2, agency: 'PRRI', title: 'Community-Based Rubber Nursery Management', type: 'Extension Activity', start: '2025-06-10', end: '2025-06-12', venue: 'Ipil, Zamboanga Sibugay', status: 'ongoing', capacity: 40, funding: 'GAA 2025', public: true },
    { key: 3, agency: 'PRRI', title: 'Pest and Disease Management for Rubber Farms', type: 'Seminar', start: '2025-05-22', end: '2025-05-22', venue: 'Kabacan, North Cotabato', status: 'completed', capacity: 70, funding: 'GAA 2025', public: true },
    { key: 4, agency: 'DA-BAR', title: 'Results-Based Monitoring Workshop', type: 'Workshop', start: '2025-07-08', end: '2025-07-09', venue: 'Quezon City', status: 'upcoming', capacity: 35 },
    { key: 5, agency: 'DA-BAR', title: 'Agricultural Innovation Systems Forum', type: 'Forum', start: '2025-08-14', end: '2025-08-14', venue: 'Los Baños, Laguna', status: 'draft', capacity: 80 },
    { key: 6, agency: 'PRRI', title: 'Rubber Clone Selection Field Day', type: 'Extension Activity', start: '2025-07-22', end: '2025-07-22', venue: 'PRRI Experiment Station, Zamboanga Sibugay', status: 'upcoming', capacity: 30, funding: 'Agency Fund' },
    // Same title as activity 1: agencies often run a training again under the same name
    { key: 7, agency: 'PRRI', title: 'Rubber Production and Tapping Technology', type: 'Skills Training', start: '2025-03-11', end: '2025-03-13', venue: 'Kabasalan, Zamboanga Sibugay', status: 'completed', capacity: 40, funding: 'GAA 2025' },
];

/** Full details of activity 1 (the demo activity of the workspace). */
const ACTIVITY_DETAILS = {
    1: {
        description: 'A three-day capability-building program designed to strengthen participants’ practical knowledge in sustainable rubber production, proper tapping techniques, and post-harvest handling.',
        lead: 'Dr. Marissa L. Flores',
        agencies: '6 partner organizations',
        audience: 'rubber farmers',
        topics: 'Rubber production, Tapping, Plantation management',
        documentation: 'Photo, attendance and report',
        objectives: ['Perform correct tapping on a mature tree', 'Identify rubber clones suited to their site', 'Apply basic latex quality control'],
        outcomes: ['Participants adopt S/2 d3 tapping on their farms', 'Participants cascade the training to neighbouring farmers'],
        programFlow: { file: 'Program_Flow_2025.pdf', type: 'Program flow', size: '0.8 MB', uploaded: 'Jun 05, 2025' },
        partners: [
            { partner: 'self', role: 'implementing', notes: 'Default role, plans and runs the activity' },
            { partner: 'DA Region IX', role: 'funding', notes: 'GAA 2025 co-funding' },
            { partner: 'Zamboanga Sibugay LGU', role: 'collaborating', notes: 'Venue and logistics support' },
            { partner: 'Rubber Growers Association', role: 'participating', notes: 'Nominates 12 farmer-participants' },
        ],
    },
};

/** [activity key, category, item, qty, unit cost, funding, actual spent] */
const BUDGET_ITEMS = [
    [1, 'Venue', 'Training hall rental, 3 days', 3, 13000, 'GAA 2025'],
    [1, 'Meals', 'Lunch and snacks for 50 participants', 150, 180, 'GAA 2025'],
    [1, 'Materials', 'Tapping knives and training kits', 50, 250, 'Agency Fund'],
    [1, 'Honoraria', 'Resource persons', 3, 8000, 'GAA 2025'],
    [1, 'Transportation', 'Field visit vehicle', 1, 15000, 'Agency Fund'],
    [2, 'Venue', 'Nursery site and hall', 3, 10000, 'GAA 2025', 30000],
    [2, 'Meals', 'Meals for 40 participants', 120, 150, 'GAA 2025', 19400],
    [2, 'Materials', 'Rubber seedlings (RRIM 600)', 400, 35, 'Partner Grant', 14000],
    [2, 'Honoraria', 'Nursery specialists', 2, 8000, 'GAA 2025', 16000],
    [2, 'Supplies', 'Polybags, fertilizer, tools', 1, 6000, 'Agency Fund', 7250],
    [3, 'Venue', 'Municipal hall', 1, 15000, 'GAA 2025', 15000],
    [3, 'Meals', 'Meals for 60 participants', 60, 150, 'GAA 2025', 8700],
    [3, 'Materials', 'Pest identification guides', 80, 100, 'Agency Fund', 7900],
    [6, 'Venue', 'Experiment station field area', 1, 8000, 'Agency Fund'],
    [6, 'Meals', 'Meals for 30 participants', 60, 160, 'Agency Fund'],
];

/** Planned events on the calendar (not activities yet). */
const PLANS = [
    { title: 'Farmer Field School Kickoff', type: 'Extension Activity', start: '2025-06-18', end: '2025-06-19', venue: 'Siay, Zamboanga Sibugay', funding: 'Agency Fund', published: false },
    { title: 'Clone Evaluation Field Day', type: 'Extension Activity', start: '2025-08-06', end: '2025-08-07', venue: 'PRRI Experiment Station', funding: 'GAA 2025', published: true },
    { title: 'Training Needs Assessment Workshop', type: 'Workshop', start: '2025-02-12', end: '2025-02-13', venue: 'PRRI Main Office', funding: 'Agency Fund', published: false },
    { title: 'Rubber Marketing Seminar', type: 'Seminar', start: '2025-10-15', end: '2025-10-15', venue: 'Ipil Convention Hall', funding: 'Partner Grant', published: true },
];

/** Participants (they use the mobile app). `activities` are activity keys they registered for. */
const PARTICIPANTS = [
    { email: 'juan.delacruz@email.com', first: 'Juan', last: 'Dela Cruz', affiliation: 'Siay Rubber Farmers Association', category: 'Farmer cooperative or association member', municipality: 'Siay', province: 'Zamboanga Sibugay', activities: [1, 2, 3], joined: '2025-06-02' },
    { email: 'maria.santos@ipil.gov.ph', first: 'Maria', last: 'Santos', affiliation: 'LGU Ipil Agriculture Office', category: 'LGU or government staff', municipality: 'Ipil', province: 'Zamboanga Sibugay', activities: [1, 2, 3], joined: '2025-05-28', alsoIn: 'CATC' },
    { email: 'rogelio.m@email.com', first: 'Rogelio', last: 'Mendoza', affiliation: 'Kabasalan Farmers Cooperative', category: 'Farmer', municipality: 'Kabasalan', province: 'Zamboanga Sibugay', activities: [1, 2], joined: '2025-06-03' },
    { email: 'elena.garcia@email.com', first: 'Elena', last: 'Garcia', affiliation: 'Naga Rubber Growers Association', category: 'Farmer', municipality: 'Naga', province: 'Zamboanga Sibugay', activities: [1], joined: '2025-06-05', status: 'pending', suspendedAccount: true },
    { email: 'areyes@rtlim.gov.ph', first: 'Antonio', last: 'Reyes', affiliation: 'R.T. Lim Municipal Agriculture', category: 'LGU or government staff', municipality: 'Ipil', province: 'Zamboanga Sibugay', activities: [1, 3], joined: '2025-05-30' },
    { email: 'mario.dc@email.com', first: 'Mario', last: 'Dela Cruz', affiliation: 'Siay Rubber Farmers Association', category: 'Farmer cooperative or association member', municipality: 'Siay', province: 'Zamboanga Sibugay', activities: [1, 2], joined: '2025-06-04' },
    { email: 'liza.ramos@email.com', first: 'Liza', last: 'Ramos', affiliation: 'Ipil Rubber Planters Group', category: 'Farmer', municipality: 'Ipil', province: 'Zamboanga Sibugay', activities: [1, 3], joined: '2025-06-06' },
    { email: 'alex.v@email.com', first: 'Alex', last: 'Villanueva', affiliation: 'Zamboanga Sibugay State College', category: 'Student', municipality: 'Ipil', province: 'Zamboanga Sibugay', activities: [1], joined: '2025-06-07' },
];
const PARTICIPANT_PASSWORD = 'Participant-2026';

const INVITES = [
    { code: 'PRRI-FARM-2025', category: 'Farmer', expires: '2025-12-31', limit: 200 },
    { code: 'PRRI-LGU-0612', category: 'LGU or government staff', expires: '2025-06-30', limit: 30 },
    { code: 'PRRI-OPEN-MAR', category: null, expires: '2025-03-31', limit: 100 },
];

/** Notifications of the sample Agency Administrator. */
const NOTIFICATIONS = [
    { title: 'New registration', body: 'Liza Ramos registered for Rubber Production and Tapping Technology.', link: '/activities/{1}', minutesAgo: 5 },
    { title: 'Feedback received', body: '3 new responses for Rubber Tapping Techniques.', link: '/activities/{1}', minutesAgo: 60 },
    { title: 'Reentry plan submitted', body: 'Maria Santos submitted a reentry plan.', link: '/activities/{1}', minutesAgo: 180 },
    { title: 'Budget alert', body: 'Community-Based Rubber Nursery Management is over its allocation.', link: '/budget', minutesAgo: 1440, read: true },
    { title: 'Starts tomorrow', body: 'Farmer Field School Kickoff begins tomorrow.', link: '/calendar', minutesAgo: 1500, read: true },
];

const AUDIT = [
    { action: 'Created agency directly', target_type: 'agency', target_label: 'Philippine Rubber Research Institute', at: '2025-01-06T08:30:00+08:00' },
    { action: 'Approved application', target_type: 'agency_application', target_label: 'Cotabato Agri-Training Center', at: '2025-05-23T09:14:00+08:00', agency: 'CATC' },
];

module.exports = {
    SUPER_ADMIN, DEMO_PASSWORD, STAFF, AGENCIES, APPLICATIONS, PARTNERS, FUNDING, ANNUAL_BUDGET, ACTIVITIES, ACTIVITY_DETAILS,
    BUDGET_ITEMS, PLANS, PARTICIPANTS, PARTICIPANT_PASSWORD, INVITES, NOTIFICATIONS, AUDIT,
};
