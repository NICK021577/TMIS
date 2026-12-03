import { downloadFile } from './download';
import { makeReportPdf } from './pdf';
import { makeXlsx } from './office';
import { estOf, parseRange } from './budgetModel';

/**
 * The tables behind the exports. Each is { heading, head, rows }, so the same table goes into the
 * PDF, the Excel workbook and the screen. Everything comes from records the console already has.
 */

export const SEXES = ['Female', 'Male', 'Not stated'];
const AGE_GROUPS = [['17 and below', 0, 17], ['18–30', 18, 30], ['31–45', 31, 45], ['46–59', 46, 59], ['60 and above', 60, 200]];
export const ageGroupOf = (age) => (age == null ? 'Not stated' : AGE_GROUPS.find(([, lo, hi]) => age >= lo && age <= hi)?.[0] ?? 'Not stated');

const share = (n, of) => (of ? `${Math.round((n / of) * 100)}%` : '—');
const money = (n) => Math.round(n * 100) / 100;

/** Unique participants of these activities, with their profile (sex and age are "Not stated" when unknown). */
export function participantsIn(activities, analytics, people) {
  const byUser = new Map(people.map((p) => [p.userId, p]));
  const ids = new Set(activities.flatMap((a) => analytics[a.id]?.participantIds ?? []));
  return [...ids].map((id) => byUser.get(id) ?? { userId: id, sex: 'Not stated', age: null, category: '', location: '' });
}

/** Rows of [group, female, male, not stated, total, share]. */
function bySex(list, keyOf, order) {
  const groups = new Map((order ?? []).map((k) => [k, []]));
  for (const p of list) {
    const k = keyOf(p) || 'Not stated';
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(p);
  }
  const line = (label, members) => [label, ...SEXES.map((s) => members.filter((p) => (p.sex ?? 'Not stated') === s).length), members.length, share(members.length, list.length)];
  return [...[...groups].filter(([, m]) => m.length).map(([k, m]) => line(k, m)), line('Total', list)];
}

export function demographicTables(list) {
  const head = (first) => [first, ...SEXES, 'Total', 'Share'];
  return [
    { heading: 'Participants by sex and age', head: head('Age group'), rows: list.length ? bySex(list, (p) => ageGroupOf(p.age), [...AGE_GROUPS.map(([g]) => g), 'Not stated']) : [] },
    { heading: 'Participants by sex and category', head: head('Category'), rows: list.length ? bySex(list, (p) => p.category) : [] },
    { heading: 'Participants by sex and location', head: head('Municipality, province'), rows: list.length ? bySex(list, (p) => p.location) : [] },
  ];
}

/** Planned against conducted, quarter by quarter. */
export function accomplishmentTable(activities, plans, analytics) {
  const quarters = new Map();
  const at = (start) => {
    const key = `${start.slice(0, 4)} Q${Math.floor((Number(start.slice(5, 7)) - 1) / 3) + 1}`;
    if (!quarters.has(key)) quarters.set(key, { planned: 0, conducted: 0, ids: new Set(), registrations: 0 });
    return quarters.get(key);
  };
  for (const a of activities) {
    const start = a.start || (a.start === '' ? '' : parseRange(a.date).start);
    if (!start || a.status === 'Cancelled') continue;
    const q = at(start);
    q.planned += 1;
    if (a.status === 'Completed' || a.status === 'Ongoing') q.conducted += 1;
    (analytics[a.id]?.participantIds ?? []).forEach((id) => q.ids.add(id));
    q.registrations += analytics[a.id]?.registered ?? 0;
  }
  for (const p of plans) at(p.start).planned += 1;
  return {
    heading: 'Accomplishment by quarter',
    head: ['Quarter', 'Planned', 'Conducted', 'Accomplishment', 'Unique participants', 'Registrations'],
    rows: [...quarters].sort(([a], [b]) => a.localeCompare(b)).map(([k, q]) => [k, q.planned, q.conducted, share(q.conducted, q.planned), q.ids.size, q.registrations]),
  };
}

/** Allocated and spent per funding source. A summary only: liquidation stays in the accounting records. */
export function utilizationTable(activities, items) {
  const ids = new Set(activities.map((a) => a.id));
  const sources = new Map();
  for (const i of items) {
    if (!ids.has(i.activityId)) continue;
    const key = i.funding || 'No funding source';
    const s = sources.get(key) ?? { allocated: 0, spent: 0 };
    s.allocated += estOf(i);
    s.spent += i.actual ?? 0;
    sources.set(key, s);
  }
  const line = (label, s) => [label, money(s.allocated), money(s.spent), money(s.allocated - s.spent), share(s.spent, s.allocated)];
  const rows = [...sources].map(([k, s]) => line(k, s));
  if (rows.length) rows.push(line('Total', [...sources.values()].reduce((t, s) => ({ allocated: t.allocated + s.allocated, spent: t.spent + s.spent }), { allocated: 0, spent: 0 })));
  return { heading: 'Budget utilization by funding source', head: ['Funding source', 'Allocated (PHP)', 'Spent (PHP)', 'Remaining (PHP)', 'Utilization'], rows };
}

/** Share of ratings that are 4 or 5 out of 5. This is not the official ARTA CSM form. */
export function satisfactionTable(activities, analytics) {
  const rows = activities.map((a) => analytics[a.id]?.feedback).filter(Boolean);
  const total = (pick) => rows.reduce((s, f) => s + pick(f), 0);
  const line = (label, sum, n, ok) => [label, n, n ? (sum / n).toFixed(2) : '—', ok, share(ok, n)];
  const criteria = [['content', 'Content'], ['speaker', 'Resource person'], ['venue', 'Venue']]
    .map(([k, label]) => line(label, total((f) => f.criteria[k][0]), total((f) => f.criteria[k][1]), total((f) => f.criteria[k][2] ?? 0)));
  const overall = line('Overall', total((f) => f.ratingSum), total((f) => f.rated ?? 0), total((f) => f.satisfied ?? 0));
  return { heading: 'Participant satisfaction', head: ['Area', 'Ratings', 'Average (of 5)', 'Rated 4 or 5', 'Satisfied'], rows: [overall, ...criteria].filter((r) => r[1] > 0) };
}

export function speakerTable(activities, analytics) {
  const people = new Map();
  for (const a of activities) {
    for (const [name, s] of Object.entries(analytics[a.id]?.speakers ?? {})) {
      const row = people.get(name) ?? { activities: 0, sessions: 0, sum: 0, n: 0 };
      row.activities += 1;
      row.sessions += s.sessions;
      row.sum += s.ratingSum;
      row.n += s.ratings;
      people.set(name, row);
    }
  }
  return {
    heading: 'Resource person ratings',
    head: ['Resource person', 'Activities', 'Sessions held', 'Ratings', 'Average (of 5)'],
    rows: [...people].map(([name, r]) => [name, r.activities, r.sessions, r.n, r.n ? (r.sum / r.n).toFixed(2) : '—'])
      .sort((a, b) => (Number(b[4]) || 0) - (Number(a[4]) || 0)),
  };
}

/** Every certificate released to these people for these activities. */
export function certificateRegister(activities, people) {
  const titles = new Map(activities.map((a) => [a.id, a]));
  return {
    heading: 'Certificates issued',
    head: ['Certificate no.', 'Participant', 'Activity', 'Activity dates', 'Released on'],
    rows: people.flatMap((p) => (p.history ?? []).filter((h) => h.certificateNo && titles.has(h.activityId))
      .map((h) => [h.certificateNo, p.name || p.email, titles.get(h.activityId).title, titles.get(h.activityId).date, h.releasedOn ?? '']))
      .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
  };
}

export function historyTable(people, activities, heading = 'Training history') {
  const byId = new Map(activities.map((a) => [a.id, a]));
  return {
    heading,
    head: ['Participant', 'Activity', 'Dates', 'Sessions attended', 'Attendance', 'Reentry plan', 'Certificate no.'],
    rows: people.flatMap((p) => (p.history ?? []).filter((h) => byId.has(h.activityId)).map((h) => [
      p.name || p.email, byId.get(h.activityId).title, byId.get(h.activityId).date, `${h.attended} of ${h.held}`, share(h.attended, h.held), h.reentry ? 'Submitted' : '—', h.certificateNo ?? '—',
    ])),
  };
}

/** One line per registered participant of one activity: the list a training officer submits after the course. */
export function completionTable(certificateRows, people) {
  const byUser = new Map(people.map((p) => [p.userId, p]));
  return {
    heading: 'Training completion',
    head: ['No.', 'Participant', 'Sex', 'Age', 'Organization', 'Sessions attended', 'Attendance', 'Feedback', 'Reentry plan', 'Output', 'Certificate', 'Certificate no.'],
    rows: certificateRows.map((r, i) => {
      const p = byUser.get(r.userId);
      const [hit, of] = r.attended.split(' of ').map(Number);
      return [i + 1, r.name, p?.sex ?? 'Not stated', p?.age ?? '—', p?.agency || '—', r.attended, share(hit, of), r.feedback, r.reentry, r.output, r.cert, r.number ?? '—'];
    }),
  };
}

/* ── writing the files ───────────────────────────────────────────── */

const fileName = (text) => text.replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_|_$/g, '');

/** Who prepared it (the signed-in person) and a line for whoever notes it. */
export const signatoriesFor = (user, role) => [
  { label: 'Prepared by', name: user?.name ?? '', role: role ?? '' },
  { label: 'Noted by', name: '', role: 'Head of agency or unit' },
];

export async function exportPdf({ name, profile, logo, user, role, title, details, sections, landscape }) {
  const blob = await makeReportPdf({ agency: { name: profile.name, region: profile.region }, logo, title, details, sections, landscape, signatories: signatoriesFor(user, role) });
  downloadFile(`${fileName(name)}.pdf`, blob);
}

export function exportExcel({ name, details = [], title, tables }) {
  const about = { name: 'About', head: [title], rows: details.map((d) => [d]) };
  downloadFile(`${fileName(name)}.xlsx`, makeXlsx([about, ...tables.map((t) => ({ name: t.heading, head: t.head, rows: t.rows }))]));
}
