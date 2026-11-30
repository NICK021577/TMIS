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

/**
 * Inside activity 1 (Rubber Production and Tapping Technology, June 17–19, 2025): the former demo content of the
 * activity workspace. Files of documents, outputs and plans are not on disk (they answer "sample data" when opened).
 */
const WORKSPACE = {
    activity: 1,
    // [day, period, start, end, title, resource person, venue]
    sessions: [
        [1, 'AM', '08:30', '10:30', 'Introduction to Rubber Production', 'Dr. Leonilo B. Castor', 'Training Hall A'],
        [1, 'PM', '13:00', '16:00', 'Latex Handling and Quality Control', 'Ms. Joy Fabian', 'Training Hall A'],
        [2, 'AM', '08:30', '10:00', 'Rubber Tapping Techniques', 'Engr. Ana Lucero', 'Training Hall B'],
        [2, 'AM', '10:15', '11:30', 'Rubber Tapping Techniques: Hands-on', 'Mr. Ramil Ocampo', 'Nursery Area'],
        [2, 'PM', '13:00', '16:30', 'Demo Farm: Tapping Practicum', 'Engr. Ana Lucero', 'Demo Farm Block C'],
        [3, 'AM', '08:30', '11:30', 'Plantation Management', 'Mr. Dennis Ramos', 'Training Hall B'],
        [3, 'PM', '13:00', '15:30', 'Reentry Planning and Closing', 'Ms. Joy Fabian', 'Training Hall A'],
    ],
    // [day, staff email, role in the activity, responsibility, status]
    staffing: [
        [1, 'm.flores@prri.gov.ph', 'Committee', 'Chair, overall organizing', 'Assigned'],
        [1, 'l.castor@prri.gov.ph', 'Resource person', 'Rubber production session', 'Assigned'],
        [2, 'm.flores@prri.gov.ph', 'Committee', 'Chair, overall organizing', 'Assigned'],
        [2, 'a.lucero@prri.gov.ph', 'Facilitator', 'Demo farm sessions', 'Assigned'],
        [3, 'm.flores@prri.gov.ph', 'Committee', 'Chair, closing program', 'Assigned'],
        [3, 'a.lucero@prri.gov.ph', 'Facilitator', 'Day-to-day facilitation, closing', 'Pending'],
    ],
    // [type, name, unit, needed, allocated, status]
    resources: [
        ['people', 'Resource persons', 'persons', 4, 4, 'Confirmed'],
        ['venue', 'PRRI Training Hall A and B', 'halls', 2, 2, 'Confirmed'],
        ['tools', 'Tapping knives, cups, gutters', 'sets', 50, 50, 'Confirmed'],
        ['inputs', 'Rubber seedlings (demo)', 'seedlings', 200, 120, 'Partial'],
        ['inputs', 'Fertilizer (14-14-14)', 'bags', 10, 10, 'Confirmed'],
    ],
    // [file, type, uploaded, size in KB]
    documents: [
        ['Training_Memo_2025-031.pdf', 'Memo', '2025-06-10', 410],
        ['Venue_MOA_LGU.pdf', 'Agreement', '2025-06-05', 920],
        ['Certificate_Template.pdf', 'Certificate', '2025-06-12', 615],
    ],
    // The standard feedback form, sent on days 1 and 2. criterion feeds the summary (content, speaker, venue, recommend).
    feedbackDays: [1, 2],
    questions: [
        { text: 'Overall, how would you rate this session?', qtype: 'stars', criterion: 'overall', required: true },
        { text: 'The content was relevant to my work.', qtype: 'agree', criterion: 'content', required: true },
        { text: 'The resource persons explained clearly and answered questions.', qtype: 'agree', criterion: 'speaker', required: true },
        { text: 'The venue, meals and logistics were well organized.', qtype: 'rating', criterion: 'venue', required: true },
        { text: 'How do you feel after this session?', qtype: 'emoji', required: false },
        { text: 'How was the pace and delivery?', qtype: 'thumbs', required: false, options: ['Clear', 'Engaging', 'Practical', 'Too fast', 'Too long'] },
        { text: 'How likely are you to recommend this activity to others?', qtype: 'scale10', criterion: 'recommend', required: true },
        { text: 'What was the most useful part?', qtype: 'text', required: false },
        { text: 'What should we improve next time?', qtype: 'text', required: false },
    ],
    // Who checked in. Elena's account is suspended, so she has no records; Juan missed day 3.
    absent: { 'elena.garcia@email.com': [1, 2, 3], 'juan.delacruz@email.com': [3] },
    // feedback was given for the first three sessions by these people: [email, session index, overall stars, comment]
    feedback: [
        ['juan.delacruz@email.com', 0, 5, 'Dr. Castor explained the clone choices in a way that was easy to follow.'],
        ['maria.santos@ipil.gov.ph', 0, 5, null], ['rogelio.m@email.com', 0, 4, null], ['areyes@rtlim.gov.ph', 0, 5, null],
        ['mario.dc@email.com', 0, 5, null], ['liza.ramos@email.com', 0, 4, null], ['alex.v@email.com', 0, 5, null],
        ['juan.delacruz@email.com', 1, 4, null], ['maria.santos@ipil.gov.ph', 1, 4, 'Very clear explanation of latex grading. It would help to have printed handouts we can take home.'],
        ['rogelio.m@email.com', 1, 5, null], ['areyes@rtlim.gov.ph', 1, 4, null], ['mario.dc@email.com', 1, 5, null],
        ['liza.ramos@email.com', 1, 4, 'Good activity. Please add a session on pricing and where to sell.'], ['alex.v@email.com', 1, 3, null],
        ['maria.santos@ipil.gov.ph', 2, 5, 'The demo on tapping depth was the most useful part. I can use it right away with the farmers I supervise.'],
        ['juan.delacruz@email.com', 2, 5, null], ['rogelio.m@email.com', 2, 3, 'The hall got warm in the afternoon and the sound was hard to hear from the back.'],
        ['mario.dc@email.com', 2, 5, null], ['alex.v@email.com', 2, 4, null], ['areyes@rtlim.gov.ph', 2, 5, null],
    ],
    reentry: [
        {
            email: 'mario.dc@email.com', summary: 'Apply S/2 d3 tapping on 2 ha', timeline: 'By Aug 15, 2025',
            details: 'I will convert two hectares of mature RRIM 600 trees from the old S/2 d2 tapping system to S/2 d3 after the 3-day training. I will first mark new tapping panels, retrain my two hired tappers using the demonstration I practiced on Day 2, and keep a weekly yield record in a notebook to compare against last year.',
            result: 'Lower bark consumption and steadier latex yield across the dry season.', support: 'Tapping knives for two tappers and a copy of the tapping guide.',
            file: ['Mario_DelaCruz_ReentryPlan.pdf', 310],
        },
        {
            email: 'maria.santos@ipil.gov.ph', summary: 'Cascade training for 15 neighbors', timeline: 'By Sep 01, 2025',
            details: 'As an LGU agriculture technician I will hold two half-day sessions at the Ipil barangay hall for 15 neighboring rubber farmers. The sessions repeat the latex quality control and tapping basics from this training, using the handouts and the demo-farm photos.',
            result: '15 farmers trained, with an attendance sheet and photos submitted to PRRI.', support: 'Printed training handouts (15 copies) and one demonstration kit.',
            file: ['Cascade_Training_Schedule.docx', 205],
        },
        {
            email: 'liza.ramos@email.com', summary: 'Improve latex handling in my plantation', timeline: '',
            details: 'My plantation is small and the next tapping cycle only starts after the rainy season, so I cannot apply this right away. I plan to adopt the cup-lump handling and quality control steps once tapping resumes, and will share what I learn with my planters group.',
            result: 'Cleaner latex and fewer rejected lots at the buying station.', support: 'None needed for now.',
        },
    ],
    // [email, title, kind, file, size in KB, session index]
    outputs: [
        ['juan.delacruz@email.com', 'Tapping panel after practicum', 'photo', 'tapping_panel.jpg', 2458, 2],
        ['maria.santos@ipil.gov.ph', 'Demo farm layout', 'photo', 'demo_farm.jpg', 3174, 4],
        ['mario.dc@email.com', 'Group output, tapping schedule', 'file', 'tapping_schedule.xlsx', 102, 2],
        ['liza.ramos@email.com', 'Latex quality checklist', 'file', 'latex_qc_checklist.pdf', 410, 1],
        ['alex.v@email.com', 'Nursery plot sketch', 'photo', 'nursery_plot.png', 1843, 0],
        ['rogelio.m@email.com', 'Tapping practice clip', 'video', 'tapping_practice.mp4', 19046, 2],
    ],
    // An activity group with a short conversation, and an agency-wide group
    groups: [
        {
            name: 'Rubber Production Training', scope: 'activity',
            messages: [
                ['m.flores@prri.gov.ph', 'Good morning, everyone! Please bring your boots and hats for the demo farm session this afternoon.'],
                ['juan.delacruz@email.com', 'Noted, Ma’am. Will the tapping knives be provided or should we bring our own?'],
                ['alexis.ramos@prri.gov.ph', 'Knives and training kits will be provided at the registration table. See you at 1:00 PM.'],
            ],
        },
        { name: 'PRRI Participant Support', scope: 'agency', messages: [['alexis.ramos@prri.gov.ph', 'Reminder: certificates are released after the final day.']] },
    ],
};

module.exports = {
    SUPER_ADMIN, DEMO_PASSWORD, STAFF, AGENCIES, APPLICATIONS, PARTNERS, FUNDING, ANNUAL_BUDGET, ACTIVITIES, ACTIVITY_DETAILS,
    BUDGET_ITEMS, PLANS, PARTICIPANTS, PARTICIPANT_PASSWORD, INVITES, NOTIFICATIONS, AUDIT, WORKSPACE,
};
