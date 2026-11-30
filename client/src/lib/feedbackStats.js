/**
 * Feedback numbers for sessions and the whole activity.
 * `fb` is the server's summary of one session (workspace feedback.stats[sessionId]):
 *   { eligible, dist: [5★, 4★, 3★, 2★, 1★], criteria: { content?, speaker?, venue? }, recommend: % or null }
 * A form only measures the criteria it has questions for, so any criterion (and recommend) can be missing.
 */

/** Below this many responses a breakdown could point at one person, so it is not shown. */
export const MIN_RESPONSES = 5;

export const responsesOf = (fb) => (fb ? fb.dist.reduce((s, n) => s + n, 0) : 0);

export function averageOf(fb) {
  const n = responsesOf(fb);
  if (!n) return null;
  const total = fb.dist.reduce((s, c, i) => s + c * (5 - i), 0);
  return total / n;
}

export const rateOf = (fb) => (fb && fb.eligible ? responsesOf(fb) / fb.eligible : null);

/** Overall satisfaction of an activity: the average of all session ratings, weighted by how many responded. */
export function overallOf(fbs) {
  const list = fbs.filter(Boolean);
  const n = list.reduce((s, f) => s + responsesOf(f), 0);
  if (!n) return null;
  const total = list.reduce((s, f) => s + f.dist.reduce((t, c, i) => t + c * (5 - i), 0), 0);
  return total / n;
}

export function distributionOf(fbs) {
  const out = [0, 0, 0, 0, 0];
  fbs.filter(Boolean).forEach((f) => f.dist.forEach((c, i) => { out[i] += c; }));
  return out;
}

/** Weighted average of one field over the sessions that have it. */
function weighted(list, pick) {
  const rows = list.filter((f) => pick(f) != null);
  const n = rows.reduce((s, f) => s + responsesOf(f), 0);
  return n ? rows.reduce((s, f) => s + pick(f) * responsesOf(f), 0) / n : null;
}

/** Average of each criterion the forms measured, or null when none was measured. */
export function criteriaOf(fbs) {
  const list = fbs.filter(Boolean);
  const out = {};
  for (const k of Object.keys(CRITERIA_LABELS)) {
    const v = weighted(list, (f) => f.criteria?.[k]);
    if (v != null) out[k] = v;
  }
  return Object.keys(out).length ? out : null;
}

export const recommendOf = (fbs) => weighted(fbs.filter(Boolean), (f) => f.recommend);

export const CRITERIA_LABELS = { content: 'Relevance of content', speaker: 'Speaker clarity', venue: 'Venue and logistics' };

/** The strongest and weakest criterion of a session, for the "what stands out" notes (null with fewer than two). */
export function standouts(fb) {
  const entries = Object.entries(fb.criteria ?? {}).sort((a, b) => b[1] - a[1]);
  if (entries.length < 2) return null;
  return { best: entries[0], worst: entries[entries.length - 1] };
}
