import { MONTH_NAMES, parseRange, todayIso } from './budgetModel';

/**
 * Dashboard and Reports figures for any selection of activities, from the per-activity analytics the server
 * sends with the workspace state (attendance check-ins at held sessions, reentry plans, feedback).
 */

const ratio = (a, b) => (b ? a / b : null);
export const pctText = (r) => (r == null ? '—' : `${Math.round(r * 100)}%`);

export function totalsOf(activities, analytics) {
  const rows = activities.map((a) => analytics[a.id]).filter(Boolean);
  const sum = (pick) => rows.reduce((s, r) => s + pick(r), 0);
  const people = new Set(rows.flatMap((r) => r.participantIds));
  const registered = sum((r) => r.registered);
  const responses = sum((r) => r.feedback.responses);
  const criteria = {};
  for (const k of ['content', 'speaker', 'venue']) {
    const [total, n] = rows.reduce(([t, c], r) => [t + r.feedback.criteria[k][0], c + r.feedback.criteria[k][1]], [0, 0]);
    criteria[k] = n ? total / n : null;
  }
  return {
    participants: people.size,
    registered,
    sessionsHeld: sum((r) => r.sessionsHeld),
    attendanceRate: ratio(sum((r) => r.attendanceHits), sum((r) => r.attendancePossible)),
    reentrySubmitted: sum((r) => r.reentrySubmitted),
    reentryRate: ratio(sum((r) => r.reentrySubmitted), registered),
    responses,
    feedbackRate: ratio(responses, sum((r) => r.feedback.eligible)),
    rating: ratio(sum((r) => r.feedback.ratingSum), responses),
    criteria,
  };
}

/** Unique participants per activity type, highest first: [{ label, count, pct }] (pct of all unique participants). */
export function participationByType(activities, analytics) {
  const all = new Set();
  const byType = {};
  for (const a of activities) {
    const ids = analytics[a.id]?.participantIds ?? [];
    ids.forEach((id) => all.add(id));
    const set = (byType[a.type || 'Other'] ??= new Set());
    ids.forEach((id) => set.add(id));
  }
  return Object.entries(byType).map(([label, set]) => ({ label, count: set.size, pct: all.size ? Math.round((set.size / all.size) * 100) : 0 }))
    .filter((r) => r.count > 0).sort((a, b) => b.count - a.count);
}

/** Activities that started in each of the last `months` months (ending this month). */
export function monthlyTrend(activities, months = 6) {
  const today = todayIso();
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7)) - 1;
  return Array.from({ length: months }, (_, i) => {
    const n = y * 12 + m - (months - 1 - i);
    const key = `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}`;
    const v = activities.filter((a) => a.status !== 'Draft' && a.status !== 'Cancelled' && (a.start || parseRange(a.date).start).slice(0, 7) === key).length;
    return { label: MONTH_NAMES[n % 12].slice(0, 3), v };
  });
}
