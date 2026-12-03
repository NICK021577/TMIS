const fs = require('fs/promises');
const path = require('path');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { SALT } = require('../config/config');
const {
    User, Agency, AgencyRole, AgencyMembership, ParticipantProfile, ParticipantCategory, PartnerAgency, FundingSource, ActivityType,
    Activity, ActivityObjective, ActivityOutcome, ActivityPartner, Registration, Invitation, Notification, Session, Staffing, Material,
    Attendance, Feedback, FeedbackQuestion, FeedbackAnswer, ReentryPlan, OutputSubmission, Certificate, MessageGroup, GroupMember, Message,
} = require('../models');
const { findOrCreate, provisionAgency } = require('../utils/provision');
const { UPLOAD_ROOT } = require('../utils/files');
const { isoDate } = require('../utils/format');

/**
 * The participant app's former sample data (Unifyle_App/src/data/mock.ts, sample.ts, extras.ts), as real records.
 * Dates are relative to the day the seed runs, so the app always has an activity on its Day 2, upcoming ones to
 * register for and completed ones with feedback and a released certificate.
 *
 * Participant account: ronaldrichards@gmail.com / Participant-2026
 * Safe to run again: activities are found by their activity code, the rest by its natural key.
 */

const PASSWORD = 'Participant-2026';
const STAFF_PASSWORD = 'Unifyle-Demo-2026';
const DAY = 86400000;

/* ── organizations (agency.brand.mobile keeps the app's colours, agency.contact the Contact tab) ── */
const contact = (short, region, extra = {}) => ({
    website: `${short.toLowerCase().replace(/[^a-z0-9]/g, '')}.gov.ph`,
    address: `${short} main office, ${region}`,
    hours: 'Monday to Friday, 8:00 AM to 5:00 PM',
    ...extra,
});
const AGENCIES = [
    { short_name: 'MAES', name: 'Mindanao Agri-Extension Service', type: 'government', region: 'Zamboanga Sibugay', mobile: { color: '#C2410C', cardEnd: '#FF0004' },
        description: 'Extension service bringing farm livelihood, cooperative and enterprise programs to farming communities in Zamboanga Sibugay.',
        admin: ['Teresa', 'Bautista'] },
    { short_name: 'PCA', name: 'Philippine Coconut Authority – Zamboanga', type: 'government', region: 'Zamboanga City', mobile: { color: '#CA8A04', cardEnd: '#FFC400' },
        description: 'Regional office of the Philippine Coconut Authority, supporting coconut farmers with planting materials, training and product development.',
        admin: ['Ramon', 'Alvarez'] },
    { short_name: 'BFAR', name: 'BFAR Region IX Fisheries Office', type: 'government', region: 'Zamboanga del Norte', mobile: { color: '#0891B2', cardEnd: '#00DBFF' },
        description: 'Fisheries office for Region IX: aquaculture extension, fisherfolk registration and safety programs.',
        admin: ['Carmela', 'Villareal'] },
    { short_name: 'DA-RFO9', name: 'Department of Agriculture – Region IX', type: 'government', region: 'Zamboanga Peninsula', mobile: { color: '#4D7C0F', cardEnd: '#9BFF2E' },
        description: 'Regional field office of the Department of Agriculture for the Zamboanga Peninsula.', admin: ['Rodrigo', 'Salazar'] },
    { short_name: 'WMSU', name: 'WMSU Extension Office', type: 'academic', region: 'Zamboanga City', mobile: { color: '#B91C1C', cardEnd: '#FF7A00' },
        description: 'Extension office of Western Mindanao State University: community training in digital literacy, agriculture and livelihood.', admin: ['Fatima', 'Jaafar'] },
    { short_name: 'DOST-IX', name: 'DOST Region IX Science and Technology Office', type: 'government', region: 'Zamboanga Peninsula', mobile: { color: '#6D28D9', cardEnd: '#B84DFF' },
        description: 'Science and technology services for Region IX: smart farming, food processing and technology transfer.', admin: ['Noel', 'Tan'] },
    { short_name: 'ATI-RTC9', name: 'ATI Regional Training Center IX', type: 'government', region: 'Zamboanga Sibugay', mobile: { color: '#BE185D', cardEnd: '#FF2D87' },
        description: 'Agricultural Training Institute center for Region IX: learning sites, farmer field schools and agri-fishery entrepreneurship.', admin: ['Gloria', 'Mendez'] },
    { short_name: 'LHCB', name: 'Lanao Highlands Coconut Board', type: 'non_profit', region: 'Lanao del Norte', mobile: { color: '#475569', cardEnd: '#94A3B8' },
        description: 'Board of coconut growers in the Lanao highlands.', admin: ['Hamid', 'Pangandaman'] },
];
/** Colours and contact details for agencies the console seed already made. */
const EXISTING = {
    PRRI: { mobile: { color: '#1E9E00', cardEnd: '#2EFF00', logoColor: '#F59E0B' },
        contact: { ...contact('PRRI', 'Zamboanga Sibugay'), facts: [['Created by', 'Republic Act 10089'], ['Supervising agency', 'Department of Agriculture']] } },
    'DA-BAR': { mobile: { color: '#0F766E', cardEnd: '#2DD4BF' }, contact: contact('DA-BAR', 'Quezon City') },
};

/* ── the participant ──────────────────────────────────────────────────── */
const PARTICIPANT = {
    email: 'ronaldrichards@gmail.com', first: 'Ronald', last: 'Richards', contact: '09171234567',
    profile: { sex: 'Male', birth_date: '1990-03-14', province: 'Zamboanga Sibugay', municipality: 'Ipil' },
    affiliation: 'Ipil Rubber Growers Association',
    // [agency, category, member since, status]
    memberships: [
        ['PRRI', 'Farmer', '2025-02-12', 'active'],
        ['MAES', 'Farmer', '2025-02-12', 'active'],
        ['PCA', 'Farmer', '2025-03-03', 'active'],
        ['BFAR', 'Other', '2025-04-21', 'active'],
    ],
};

/* ── invite codes (expires: days from today, or a fixed date) ─────────── */
const INVITES = [
    { code: 'DARFO9-4K7Q', agency: 'DA-RFO9', category: 'Farmer', days: 365, limit: 200 },
    { code: 'WMSU-3XT1', agency: 'WMSU', category: null, days: 365, limit: 200 },
    { code: 'DOST9-8M2P', agency: 'DOST-IX', category: null, days: 365, limit: 200 },
    { code: 'ATI9-5R6D', agency: 'ATI-RTC9', category: null, days: 365, limit: 200 },
    { code: 'DABAR-0001', agency: 'DA-BAR', category: 'Farmer', days: 30, limit: 50 },
    { code: 'OLD-0001', agency: 'WMSU', category: null, date: '2024-12-31', limit: 50 },
];

/**
 * Activities. `from`/`to` are days from today (the app's sample "today" was June 18, 2025, Day 2 of the
 * ongoing trainings). `mine`: Ronald is registered. `workspace`: sessions, forms and records are added.
 */
const ACTIVITIES = [
    { key: 'rubber-tapping', agency: 'PRRI', type: 'Skills Training', title: 'Rubber Production and Tapping Technology', from: -1, to: 1, venue: 'PRRI Training Center, Zamboanga Sibugay', code: 'PRRI-RT01', capacity: 50, mine: true, others: ['juan.delacruz@email.com', 'maria.santos@ipil.gov.ph', 'rogelio.m@email.com', 'mario.dc@email.com', 'liza.ramos@email.com', 'areyes@rtlim.gov.ph'] },
    { key: 'rubber-nursery', agency: 'PRRI', type: 'Extension Activity', title: 'Community-Based Rubber Nursery Management', from: -1, to: 1, venue: 'Ipil, Zamboanga Sibugay', code: 'PRRI-RN02', capacity: 40, mine: true, others: ['juan.delacruz@email.com', 'alex.v@email.com'] },
    { key: 'budwood-assessment', agency: 'PRRI', type: 'Seminar', title: 'Rubber Clone Selection and Budwood Handling', from: 13, to: 13, venue: 'PRRI Training Center, Zamboanga Sibugay', code: 'PRRI-BW01', capacity: 40, others: ['juan.delacruz@email.com', 'rogelio.m@email.com', 'mario.dc@email.com'] },
    { key: 'latex-quality', agency: 'PRRI', type: 'Seminar', title: 'Pest and Disease Management for Rubber Farms', from: -27, to: -27, venue: 'Ipil, Zamboanga Sibugay', code: 'PRRI-PD03', capacity: 70, mine: true, complete: true, others: ['liza.ramos@email.com', 'areyes@rtlim.gov.ph'] },
    { key: 'maes-orientation', agency: 'MAES', type: 'Extension Activity', title: 'Farmer Livelihood Orientation', from: -1, to: 1, venue: 'Municipal Hall, Ipil', code: 'MAES-FL01', mine: true },
    { key: 'maes-coop', agency: 'MAES', type: 'Skills Training', title: 'Cooperative Bookkeeping Basics', from: 55, to: 56, venue: 'MAES Office, Ipil', code: 'MAES-CB02', capacity: 30 },
    { key: 'da-ipm', agency: 'DA-RFO9', type: 'Skills Training', title: 'Farmer Field School on Pest Management', from: -1, to: 1, venue: 'DA-RFO9 Demo Farm, Zamboanga City', code: 'DARFO9-FS01' },
    { key: 'pca-nursery', agency: 'PCA', type: 'Skills Training', title: 'Coconut Seedling Nursery Management', from: -1, to: 1, venue: 'PCA Zamboanga Office, Zamboanga City', code: 'PCA-SN01', mine: true },
    { key: 'pca-coconut-products', agency: 'PCA', type: 'Seminar', title: 'Coconut By-Products Seminar', from: 34, to: 34, venue: 'PCA Zamboanga Office, Zamboanga City', code: 'PCA-CP03', capacity: 60 },
    { key: 'bfar-tilapia', agency: 'BFAR', type: 'Extension Activity', title: 'Tilapia Pond Management', from: -1, to: 1, venue: 'BFAR Demo Pond, Dipolog City', code: 'BFAR-TP01', mine: true },
    { key: 'bfar-fisherfolk', agency: 'BFAR', type: 'Seminar', title: 'Fisherfolk Registration and Safety Seminar', from: -36, to: -36, venue: 'Municipal Gym, Sindangan', code: 'BFAR-FR02', mine: true },
    { key: 'dost-smart-farming', agency: 'DOST-IX', type: 'Seminar', title: 'Smart Farming Technologies', from: -1, to: 1, venue: 'DOST-IX Regional Office, Zamboanga City', code: 'DOST9-SF01' },
    // full: two places, both taken
    { key: 'dost-food-process', agency: 'DOST-IX', type: 'Skills Training', title: 'Food Processing and Packaging', from: 48, to: 49, venue: 'DOST-IX Regional Office, Zamboanga City', code: 'DOST9-FP04', capacity: 2, others: ['juan.delacruz@email.com', 'maria.santos@ipil.gov.ph'] },
    { key: 'ati-learning-site', agency: 'ATI-RTC9', type: 'Extension Activity', title: 'Learning Site Farmer Orientation', from: -1, to: 1, venue: 'ATI-RTC9 Learning Site, Ipil', code: 'ATI9-LS01' },
    { key: 'ati-agri-enterprise', agency: 'ATI-RTC9', type: 'Skills Training', title: 'Agri-Fishery Entrepreneurship', from: 27, to: 28, venue: 'ATI-RTC9, Ipil', code: 'ATI9-AE05', capacity: 35 },
    { key: 'wmsu-digital', agency: 'WMSU', type: 'Extension Activity', title: 'Digital Literacy for Farmers', from: -1, to: 1, venue: 'WMSU Extension Hall, Zamboanga City', code: 'WMSU-DL01' },
];

/** The rubber tapping training in detail (sample.ts overview, sessions, materials). */
const RUBBER = {
    description: 'A three-day capability-building program designed to strengthen participants’ practical knowledge in sustainable rubber production, proper tapping techniques, and post-harvest handling.',
    lead: 'Dr. Marissa L. Flores', audience: 'rubber farmers', topics: 'Rubber production, Tapping, Plantation management', documentation: 'Photo, attendance and report',
    programFlow: { file: 'Program_Flow_2025.pdf', type: 'Program flow', size: '0.8 MB' },
    objectives: ['Perform correct tapping on a mature tree', 'Identify rubber clones suited to their site', 'Apply basic latex quality control'],
    outcomes: ['Participants adopt S/2 d3 tapping on their farms', 'Participants cascade the training to neighbouring farmers'],
    partners: [
        ['self', 'implementing', 'Default role, plans and runs the activity'],
        ['DA Region IX', 'funding', 'GAA 2025 co-funding'],
        ['Zamboanga Sibugay LGU', 'collaborating', 'Venue and logistics support'],
        ['Rubber Growers Association', 'participating', 'Nominates 12 farmer-participants'],
    ],
    // [day, period, start, end, type, title, speaker, room, short code, about]
    sessions: [
        [1, 'AM', '08:30', '10:30', 'session', 'Introduction to Rubber Production', 'Dr. Leonilo B. Castor', 'Training Hall A', 'RUB-1021', 'Overview of rubber production, clone selection and site suitability.'],
        [1, 'PM', '13:00', '16:00', 'workshop', 'Latex Handling and Quality Control', 'Ms. Joy Fabian', 'Training Hall A', 'RUB-1022', 'Hands-on latex collection, handling and quality checks.'],
        [2, 'AM', '08:30', '11:30', 'session', 'Rubber Tapping Techniques', 'Engr. Ana Lucero', 'Training Hall B', 'RUB-2031', 'Tapping systems, cut depth and panel management.'],
        [2, 'PM', '13:00', '16:30', 'practicum', 'Demo Farm: Tapping Practicum', 'Engr. Ana Lucero', 'Demo Farm Block C', 'RUB-2032', 'Hands-on tapping in three stations. Bring boots and a hat. Facilitators give feedback on each participant’s cuts.'],
        [3, 'AM', '08:30', '11:30', 'session', 'Plantation Management', 'Mr. Dennis Ramos', 'Training Hall B', 'RUB-3041', 'Maintenance calendars, fertilizer schedules and plantation records.'],
        [3, 'PM', '13:00', '15:30', 'closing', 'Reentry Planning and Closing', 'Ms. Joy Fabian', 'Training Hall A', 'RUB-3042', 'Draft your reentry plan and close the activity.'],
    ],
    // [session index or null, kind, title, file name, size in KB, uploaded days before the start, url]
    materials: [
        [0, 'ppt', 'Rubber Production Introduction', 'Rubber_Production_Introduction.pptx', 4915, 5],
        [0, 'pdf', 'Participant Handbook', 'Participant_Handbook.pdf', 1946, 7],
        [1, 'word', 'Latex Quality Checklist', 'Latex_Quality_Checklist.docx', 120, 6],
        [1, 'pdf', 'Latex Grading Guide', 'Latex_Grading_Guide.pdf', 1126, 6],
        [2, 'pdf', 'Tapping Techniques', 'Tapping_Techniques.pdf', 2662, 5],
        [2, 'ppt', 'Demonstration Guide', 'Demonstration_Guide.pptx', 6451, 4],
        [2, 'image', 'Tapping Cut Reference Photo', 'Tapping_Cut_Reference.jpg', 740, 4],
        [4, 'handout', 'Plantation Management Handout', 'Plantation_Management_Handout.pdf', 980, 3],
        [5, 'word', 'Reentry Plan Template', 'Reentry_Plan_Template.docx', 85, 3],
        [null, 'link', 'PRRI Rubber Production Guide (online)', null, 0, 8, 'https://www.da.gov.ph'],
    ],
};

/** Sessions of the other activities: two a day. */
const GENERIC_SESSIONS = [
    ['Orientation and Key Concepts', 'session'], ['Hands-on Demonstration', 'workshop'],
    ['Practical Techniques', 'session'], ['Field Practicum', 'practicum'],
    ['Planning for Home Application', 'session'], ['Reentry Planning and Closing', 'closing'],
];

/** The app's feedback form (sample.ts feedbackForm), sent after every session. */
const QUESTIONS = [
    { text: 'The activity objectives were clear.', qtype: 'agree', criterion: 'content', required: true },
    { text: 'The resource persons explained the topics well.', qtype: 'rating', criterion: 'speaker', required: true },
    { text: 'The materials and activities were useful.', qtype: 'rating', required: true },
    { text: 'Overall, how satisfied are you with this session?', qtype: 'stars', criterion: 'overall', required: true },
    { text: 'Would you recommend this activity to others?', qtype: 'choice', options: ['Yes', 'Maybe', 'No'], required: true },
    { text: 'What did you like most about this session?', qtype: 'text', required: false },
    { text: 'What can we improve?', qtype: 'text', required: false },
];

/** extras.ts: what a participant needs to know about an activity. */
const participantInfo = (short) => ({
    bring: ['A valid ID', 'Boots and a hat for the field sessions', 'A water bottle and a notebook'],
    contact: { role: 'Activity coordinator', email: `training@${short.toLowerCase().replace(/[^a-z0-9]/g, '')}.gov.ph`, note: 'Write to the coordinator for questions about the schedule, the venue or your registration.' },
    directions: { tip: 'The registration desk is at the main entrance. It opens 30 minutes before the first session.' },
});

/** extras.ts updates, posted by the staff in the activity's group. [hours ago, sender email key, title, body] */
const UPDATES = [
    [50, 'coordinator', 'Meals are provided', 'Lunch and snacks are served at the training hall during all three days.'],
    [26, 'resource', 'Materials added for Day 2', 'The tapping demonstration guide is now under Materials. You can save it for offline reading.'],
    [1, 'coordinator', 'Bring boots and a hat', 'Tomorrow’s practicum is outdoors. Please wear closed shoes and bring a hat and drinking water.'],
];

/* ── helpers ─────────────────────────────────────────────────────────── */

const todayIso = () => isoDate(new Date());
const plusDays = (iso, n) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const when = (iso, hm, minutes = 0) => new Date(new Date(`${iso}T${hm}:00+08:00`).getTime() + minutes * 60000);
const at8 = (iso) => when(iso, '08:00');

/** A small, real PDF so seeded materials open on the phone. */
function samplePdf(title, lines) {
    const esc = (s) => String(s).replace(/[\\()]/g, (c) => `\\${c}`).replace(/[^\x20-\x7e]/g, '-');
    const body = [`BT /F1 20 Tf 60 760 Td (${esc(title)}) Tj ET`, ...lines.map((l, i) => `BT /F1 12 Tf 60 ${720 - i * 20} Td (${esc(l)}) Tj ET`)].join('\n');
    const objects = [
        '<< /Type /Catalog /Pages 2 0 R >>',
        '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
        `<< /Length ${Buffer.byteLength(body)} >>\nstream\n${body}\nendstream`,
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    ];
    let out = '%PDF-1.4\n';
    const offsets = [];
    objects.forEach((o, i) => { offsets.push(Buffer.byteLength(out)); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
    const xref = Buffer.byteLength(out);
    out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
    out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    return Buffer.from(out, 'latin1');
}

/** Writes a sample PDF under uploads/sample-mobile and answers its file_ref (only .pdf files are real). */
async function sampleFile(name, title, lines) {
    const ref = `sample-mobile/${name}`;
    if (!name.toLowerCase().endsWith('.pdf')) return ref; // listed, but opens as "not available"
    await fs.mkdir(path.join(UPLOAD_ROOT, 'sample-mobile'), { recursive: true });
    await fs.writeFile(path.join(UPLOAD_ROOT, ref), samplePdf(title, lines));
    return ref;
}

async function account({ email, first, last, contact: phone }, password) {
    const existing = await User.findByEmail(email);
    if (existing) return existing;
    const user = await User.create({
        email, password: await bcrypt.hash(password, SALT), first_name: first, last_name: last, contact: phone ?? null,
        status: 'active', is_super_admin: false, must_reset_password: false,
    });
    console.log(`Created account ${email}`);
    return user;
}

/* ── the seed ────────────────────────────────────────────────────────── */

async function seedMobile({ superAdmin }) {
    const by = superAdmin.id;
    const today = todayIso();

    /* Organizations: the app's agencies, each with an administrator */
    const agencies = {};
    const roles = {};
    const admins = {};
    for (const a of AGENCIES) {
        const isNew = !(await Agency.exists({ short_name: a.short_name }));
        const { agency, roles: r } = await provisionAgency({
            name: a.name, short_name: a.short_name, type: a.type, region: a.region, brand_color: a.mobile.color, description: a.description,
            contact_email: `info@${a.short_name.toLowerCase().replace(/[^a-z0-9]/g, '')}.gov.ph`,
            brand: { mobile: a.mobile }, contact: contact(a.short_name, a.region),
        }, by);
        if (isNew) console.log(`Created agency ${a.short_name}`);
        agencies[a.short_name] = agency;
        roles[a.short_name] = r;
        const email = `${a.admin[0].toLowerCase()}.${a.admin[1].toLowerCase()}@${a.short_name.toLowerCase().replace(/[^a-z0-9]/g, '')}.gov.ph`;
        const admin = await account({ email, first: a.admin[0], last: a.admin[1] }, STAFF_PASSWORD);
        await findOrCreate(AgencyMembership, { agency_id: agency.id, user_id: admin.id }, { role_id: r['Agency Administrator'].id, status: 'active', joined_at: at8('2025-01-15'), created_by: by });
        admins[a.short_name] = admin;
    }
    for (const [short, extra] of Object.entries(EXISTING)) {
        const agency = await Agency.findOne({ short_name: short });
        if (!agency) continue;
        const brand = { ...(agency.brand ?? {}), mobile: extra.mobile };
        agencies[short] = await Agency.findByIdAndUpdate(agency.id, { brand, ...(agency.contact ? {} : { contact: extra.contact }) });
        roles[short] = Object.fromEntries((await AgencyRole.find({ agency_id: agency.id })).map((r) => [r.name, r]));
        const adminRole = roles[short]['Agency Administrator'];
        const m = await AgencyMembership.findOne({ agency_id: agency.id, role_id: adminRole.id, status: 'active' });
        admins[short] = m ? await User.findById(m.user_id) : superAdmin;
    }
    const prriStaff = {
        coordinator: await User.findByEmail('m.flores@prri.gov.ph') ?? admins.PRRI,
        resource: await User.findByEmail('a.lucero@prri.gov.ph') ?? admins.PRRI,
    };

    /* DA-BAR invites Ronald through Dir. Marites Ocampo */
    const marites = await account({ email: 'marites.ocampo@dabar.gov.ph', first: 'Marites', last: 'Ocampo' }, STAFF_PASSWORD);
    await findOrCreate(AgencyMembership, { agency_id: agencies['DA-BAR'].id, user_id: marites.id }, {
        role_id: roles['DA-BAR']['Committee Member'].id, status: 'active', joined_at: at8('2025-02-20'), created_by: by,
    });

    /* The participant */
    const ronald = await account(PARTICIPANT, PASSWORD);
    await findOrCreate(ParticipantProfile, { user_id: ronald.id }, { ...PARTICIPANT.profile, onboarded_at: at8('2025-02-12') });
    const categoryId = async (agencyId, name) => (name ? (await ParticipantCategory.findOne({ agency_id: agencyId, name }))?.id ?? null : null);
    for (const [short, category, since, status] of PARTICIPANT.memberships) {
        await findOrCreate(AgencyMembership, { agency_id: agencies[short].id, user_id: ronald.id }, {
            role_id: roles[short].Participant.id, category_id: await categoryId(agencies[short].id, category), affiliation: PARTICIPANT.affiliation,
            status, joined_at: at8(since), created_by: ronald.id,
        });
    }
    // invited to DA-BAR (answered on the Workspaces page)
    await findOrCreate(AgencyMembership, { agency_id: agencies['DA-BAR'].id, user_id: ronald.id }, {
        role_id: roles['DA-BAR'].Participant.id, category_id: await categoryId(agencies['DA-BAR'].id, 'Farmer'), status: 'invited', joined_at: new Date(), created_by: marites.id,
    });
    // LHCB removed his access three weeks ago
    if (!(await AgencyMembership.exists({ agency_id: agencies.LHCB.id, user_id: ronald.id }))) {
        const removed = new Date(Date.now() - 21 * DAY);
        const m = await AgencyMembership.create({
            agency_id: agencies.LHCB.id, user_id: ronald.id, role_id: roles.LHCB.Participant.id, status: 'suspended', joined_at: at8('2024-11-04'), created_by: ronald.id,
        });
        await AgencyMembership.findByIdAndUpdate(m.id, { updated_by: admins.LHCB.id });
        // keep the date it was revoked
        const { sql } = require('../config/dbConnect');
        await sql`update agency_membership set updated_at = ${removed} where id = ${m.id}`;
    }

    /* Invite codes */
    for (const i of INVITES) {
        const agency = agencies[i.agency];
        await findOrCreate(Invitation, { code: i.code }, {
            agency_id: agency.id, role_id: roles[i.agency].Participant.id, category_id: await categoryId(agency.id, i.category),
            expires_at: i.date ? new Date(`${i.date}T23:59:59+08:00`) : new Date(`${plusDays(today, i.days)}T23:59:59+08:00`),
            max_uses: i.limit, created_by: admins[i.agency].id,
        });
    }

    /* Activities */
    const created = [];
    for (const a of ACTIVITIES) {
        const agency = agencies[a.agency];
        const admin = admins[a.agency];
        let activity = await Activity.findOne({ join_code: a.code });
        const start = plusDays(today, a.from);
        const end = plusDays(today, a.to);
        if (!activity) {
            const type = await findOrCreate(ActivityType, { agency_id: agency.id, name: a.type }, { created_by: admin.id });
            const funding = await findOrCreate(FundingSource, { agency_id: agency.id, name: a.agency === 'PRRI' ? 'GAA 2025' : 'Agency Fund' }, { created_by: admin.id });
            const rubber = a.key === 'rubber-tapping';
            activity = await Activity.create({
                agency_id: agency.id, activity_type_id: type.id, funding_source_id: funding.id, title: a.title, venue: a.venue, start_date: start, end_date: end,
                max_participants: a.capacity ?? null, is_public: true, status: 'upcoming', join_code: a.code,
                description: rubber ? RUBBER.description : `${a.title} is a ${a.type.toLowerCase()} organized by ${agency.name}. Participants learn practical skills they can apply on their own farms and in their communities.`,
                audience: rubber ? RUBBER.audience : 'participants',
                topic: rubber ? RUBBER.topics : a.type,
                details: {
                    lead: rubber ? RUBBER.lead : `${agency.short_name} training coordinator`,
                    topics: rubber ? RUBBER.topics : a.type,
                    documentation: 'Photo, attendance and report',
                    ...(rubber ? { programFlow: RUBBER.programFlow } : {}),
                    participantInfo: participantInfo(agency.short_name),
                    certificates: { mode: 'auto', autoRelease: true },
                },
                created_by: admin.id,
            });
            created.push(a);
            console.log(`Created activity ${a.agency}: ${a.title} (${start})`);
            // overview: objectives, outcomes and partners
            const lines = (list) => list.map((t, i) => ({ agency_id: agency.id, activity_id: activity.id, text: t, sort_order: i, created_by: admin.id }));
            await ActivityObjective.insertMany(lines(rubber ? RUBBER.objectives : [
                `Explain the key practices covered in ${a.title}`, 'Apply the recommended techniques in a hands-on practicum', 'Prepare a simple plan to use what was learned back home',
            ]));
            await ActivityOutcome.insertMany(lines(rubber ? RUBBER.outcomes : [
                'Participants can apply the recommended practices', 'Each participant leaves with a reentry plan', `A completion report is filed with ${agency.short_name}`,
            ]));
            const partners = rubber ? RUBBER.partners : [['self', 'implementing', 'Default role, plans and runs the activity'], ['DA Region IX', 'collaborating', 'Technical support'], ['Local government unit', 'collaborating', 'Venue and logistics support']];
            for (const [name, role, notes] of partners) {
                const partner = name === 'self'
                    ? await PartnerAgency.findOne({ agency_id: agency.id, is_self: true })
                    : await findOrCreate(PartnerAgency, { agency_id: agency.id, name }, { type: 'government_agency', created_by: admin.id });
                await ActivityPartner.create({ agency_id: agency.id, activity_id: activity.id, partner_id: partner.id, role, notes, created_by: admin.id });
            }
        }
        a.activity = activity;

        /* registrations */
        const people = [...(a.mine ? [ronald] : [])];
        for (const email of a.others ?? []) { const u = await User.findByEmail(email); if (u) people.push(u); }
        for (const u of people) {
            if (u.id !== ronald.id && !(await AgencyMembership.exists({ agency_id: agency.id, user_id: u.id }))) {
                await AgencyMembership.create({ agency_id: agency.id, user_id: u.id, role_id: roles[a.agency].Participant.id, status: 'active', joined_at: at8('2025-03-01'), created_by: u.id });
            }
            await findOrCreate(Registration, { activity_id: activity.id, user_id: u.id }, { agency_id: agency.id, status: 'registered', registered_at: new Date(at8(start).getTime() - 10 * DAY) });
        }
    }

    /* Inside the activities Ronald attends: sessions, materials, feedback forms, his records, the group */
    for (const a of ACTIVITIES.filter((x) => x.mine)) {
        if (await Session.exists({ activity_id: a.activity.id })) continue;
        await seedWorkspace(a, { agency: agencies[a.agency], admin: admins[a.agency], ronald, staff: prriStaff });
    }

    /* PRRI's agency-wide group: Ronald is a member */
    const support = await MessageGroup.findOne({ agency_id: agencies.PRRI.id, scope: 'agency' });
    if (support) await findOrCreate(GroupMember, { group_id: support.id, user_id: ronald.id }, { agency_id: agencies.PRRI.id, muted: false, is_admin: false, silenced: false, joined_at: at8('2025-02-12') });

    /* Ronald's notifications (sample.ts notificationItems), added once */
    if (!(await Notification.exists({ user_id: ronald.id, title: 'Session starts soon' }))) {
        const act = (key) => `/activities/${ACTIVITIES.find((x) => x.key === key).activity.id}`;
        const ago = (minutes) => new Date(Date.now() - minutes * 60000);
        await Notification.insertMany([
            { agency_id: agencies['DA-BAR'].id, title: 'Invitation from DA-BAR', body: 'Invited by Dir. Marites Ocampo. Open Workspaces to accept or decline.', link: '/workspaces', created_at: ago(30) },
            { agency_id: agencies.PRRI.id, title: 'Session starts soon', body: 'Demo Farm: Tapping Practicum begins at 1:00 PM today. Bring boots and a hat.', link: act('rubber-tapping'), created_at: ago(60) },
            { agency_id: agencies.PRRI.id, title: 'New material uploaded', body: '“Demonstration Guide” was added to Session 2: Rubber Tapping Techniques.', link: act('rubber-tapping'), created_at: ago(26 * 60) },
            { agency_id: agencies.MAES.id, title: 'Registration is open', body: 'Cooperative Bookkeeping Basics is open. Ask MAES for the activity code to join.', link: act('maes-coop'), created_at: ago(2 * 1440) },
            { agency_id: agencies.BFAR.id, title: 'Feedback requested', body: 'Please share your feedback for the Fisherfolk Registration and Safety Seminar.', link: act('bfar-fisherfolk'), created_at: ago(3 * 1440) },
            { agency_id: agencies.LHCB.id, title: 'Access removed', body: 'Lanao Highlands Coconut Board removed your access.', link: '/workspaces', created_at: ago(21 * 1440), read_at: ago(20 * 1440) },
        ].map((n) => ({ ...n, user_id: ronald.id })));
    }
    console.log('Participant app data ready: ronaldrichards@gmail.com / Participant-2026');
}

/** Sessions, materials, forms, Ronald's attendance, feedback, plan, output and certificate, and the activity group. */
async function seedWorkspace(a, { agency, admin, ronald, staff }) {
    const activity = a.activity;
    const rubber = a.key === 'rubber-tapping';
    const base = { agency_id: agency.id, created_by: admin.id };
    const first = isoDate(activity.start_date);
    const dayCount = Math.round((Date.parse(isoDate(activity.end_date)) - Date.parse(first)) / DAY) + 1;
    const dayDate = (n) => plusDays(first, n - 1);
    const now = Date.now();

    // [day, period, start, end, type, title, speaker, room, code, about]
    const plan = rubber ? RUBBER.sessions : Array.from({ length: dayCount * 2 }, (_, i) => {
        const [title, type] = GENERIC_SESSIONS[dayCount === 1 ? (i === 0 ? 0 : 5) : i % GENERIC_SESSIONS.length];
        const pm = i % 2 === 1;
        return [Math.floor(i / 2) + 1, pm ? 'PM' : 'AM', pm ? '13:00' : '08:30', pm ? '16:00' : '11:30', type, title,
            `${admin.first_name} ${admin.last_name}`, pm ? 'Field area' : 'Main hall', `${agency.short_name.replace(/[^A-Z0-9]/g, '').slice(0, 4)}-${Math.floor(i / 2) + 1}${pm ? 2 : 1}${activity.id % 10}`,
            `${title} for the participants of ${activity.title}.`];
    });
    const sessions = [];
    for (const [n, period, start, end, type, title, speaker, room, code, about] of plan) {
        const date = dayDate(n);
        sessions.push(await Session.create({
            ...base, activity_id: activity.id, title, session_type: type, session_date: date, period, start_time: start, end_time: end, room, speaker, description: about,
            qr_token: crypto.randomBytes(24).toString('hex'), short_code: code,
            opens_at: when(date, start, -30), closes_at: when(date, end, 30), feedback_opens_at: when(date, end),
        }));
    }
    const ended = (s) => now > when(isoDate(s.session_date), String(s.end_time).slice(0, 5)).getTime();

    // the feedback form on every day
    const forms = {};
    for (let n = 1; n <= dayCount; n += 1) {
        forms[dayDate(n)] = [];
        for (const [i, q] of QUESTIONS.entries()) {
            forms[dayDate(n)].push(await FeedbackQuestion.create({ ...base, activity_id: activity.id, form_date: dayDate(n), sort_order: i, archived: false, options: q.options ?? null, criterion: q.criterion ?? null, text: q.text, qtype: q.qtype, required: q.required }));
        }
    }
    await Activity.findByIdAndUpdate(activity.id, { details: { ...(activity.details ?? {}), feedbackForms: Object.keys(forms) } });

    // materials
    if (rubber) {
        for (const [index, kind, title, file, kb, before, url] of RUBBER.materials) {
            const s = index === null ? null : sessions[index];
            const ref = file ? await sampleFile(file, title, [`${activity.title}`, s ? `Session: ${s.title}` : 'General reference', `Resource person: ${s?.speaker ?? agency.name}`, '', 'Sample material from the UniFyle seed data.']) : null;
            await Material.create({
                agency_id: agency.id, activity_id: activity.id, session_id: s?.id ?? null, uploaded_by: staff.resource.id, title, kind,
                file_ref: ref, file_name: file, url: url ?? null, size_bytes: kb ? kb * 1024 : null, uploaded_at: at(plusDays(first, -before)),
            });
        }
    } else {
        const file = `${activity.title.replace(/[^A-Za-z0-9]+/g, '_')}_Handout.pdf`;
        await Material.create({
            agency_id: agency.id, activity_id: activity.id, session_id: sessions[0].id, uploaded_by: admin.id, title: `${activity.title} Handout`, kind: 'pdf',
            file_ref: await sampleFile(file, `${activity.title}`, ['Participant handout', agency.name, '', 'Sample material from the UniFyle seed data.']), file_name: file, size_bytes: 640 * 1024, uploaded_at: at(plusDays(first, -3)),
        });
    }

    // Ronald attended every session that has ended (in and out)
    for (const s of sessions.filter(ended)) {
        const date = isoDate(s.session_date);
        for (const [direction, time] of [['in', when(date, String(s.start_time).slice(0, 5), -9)], ['out', when(date, String(s.end_time).slice(0, 5), 4)]]) {
            await Attendance.create({ agency_id: agency.id, session_id: s.id, user_id: ronald.id, client_id: crypto.randomUUID(), direction, method: 'qr', device_created_at: time, server_received_at: time, sync_status: 'synced' });
        }
    }

    // feedback: the rubber training's first session, and every session of the completed seminar
    const rate = a.complete ? sessions.filter(ended) : rubber ? sessions.slice(0, 1).filter(ended) : [];
    for (const s of rate) {
        const fb = await Feedback.create({ agency_id: agency.id, session_id: s.id, user_id: ronald.id, client_id: crypto.randomUUID(), rating: 5, comments: 'The demonstrations were clear and practical.', is_anonymous: false, submitted_at: when(isoDate(s.session_date), String(s.end_time).slice(0, 5), 20) });
        await FeedbackAnswer.insertMany(forms[isoDate(s.session_date)].map((q) => ({
            agency_id: agency.id, feedback_id: fb.id, question_id: q.id,
            ...(q.qtype === 'choice' ? { text_value: 'Yes' } : q.qtype === 'text' ? { text_value: q.sort_order === 5 ? 'The demonstrations were clear and practical.' : 'More time for hands-on practice.' } : { rating_value: q.qtype === 'stars' ? 5 : 4 }),
        })));
    }

    // the completed seminar: plan, output and a released certificate
    if (a.complete) {
        await ReentryPlan.create({
            agency_id: agency.id, activity_id: activity.id, user_id: ronald.id, client_id: crypto.randomUUID(),
            summary: 'Monthly pest scouting on my 2 ha rubber farm', timeline: 'Starting next month',
            details: 'I will walk my plantation every month to check for leaf blight and white root disease, record what I find, and treat affected trees as shown in the seminar.',
            expected_result: 'Fewer trees lost to disease and earlier treatment.', support_needed: 'A copy of the pest identification guide.',
            status: 'submitted', submitted_at: when(isoDate(activity.end_date), '17:00'),
        });
        const file = 'Pest_Scouting_Notes.pdf';
        await OutputSubmission.create({
            agency_id: agency.id, activity_id: activity.id, session_id: sessions[0].id, user_id: ronald.id, client_id: crypto.randomUUID(), title: 'Pest scouting notes', kind: 'file',
            file_ref: await sampleFile(file, 'Pest scouting notes', ['Ronald Richards', activity.title, '', 'Sample output from the UniFyle seed data.']), file_name: file, size_bytes: 1200, submitted_at: when(isoDate(activity.end_date), '16:30'),
        });
        await Certificate.create({
            agency_id: agency.id, activity_id: activity.id, user_id: ronald.id, certificate_no: `${agency.short_name}-${activity.id}-${String(ronald.id).padStart(4, '0')}`,
            status: 'released', released_at: when(plusDays(isoDate(activity.end_date), 3), '09:00'),
        });
        await Notification.create({ agency_id: agency.id, user_id: ronald.id, title: 'Certificate released', body: `Your certificate for ${activity.title} is ready in the UniFyle app.`, link: `/activities/${activity.id}`, created_at: when(plusDays(isoDate(activity.end_date), 3), '09:00'), read_at: new Date() });
    }

    // the activity's group, with the staff's updates (extras.ts) in the rubber training
    const regs = await Registration.find({ activity_id: activity.id });
    const group = await MessageGroup.create({ ...base, activity_id: activity.id, name: activity.title, scope: 'activity', archived: false, admins_only: false });
    const members = [...new Set([admin.id, ...(rubber ? [staff.coordinator.id, staff.resource.id] : []), ...regs.map((r) => r.user_id)])];
    await GroupMember.insertMany(members.map((id) => ({ agency_id: agency.id, group_id: group.id, user_id: id, muted: false, is_admin: id === admin.id, silenced: false, joined_at: new Date(now - 7 * DAY) })));
    if (rubber) {
        for (const [hours, who, title, body] of UPDATES) {
            await Message.create({ agency_id: agency.id, group_id: group.id, sender_id: staff[who].id, body: `${title}\n${body}`, sent_at: new Date(now - hours * 3600000), removed: false });
        }
    } else {
        await Message.create({ agency_id: agency.id, group_id: group.id, sender_id: admin.id, body: `Welcome!\nWelcome to ${activity.title}. Check the Sessions tab for the schedule and bring a valid ID.`, sent_at: new Date(now - 2 * DAY), removed: false });
    }
    console.log(`Seeded the participant workspace of: ${activity.title}`);
}

const at = (iso) => new Date(`${iso}T09:00:00+08:00`);

module.exports = { seedMobile, PARTICIPANT, PASSWORD };
