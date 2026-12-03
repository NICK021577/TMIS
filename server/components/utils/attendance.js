const { isoDate } = require('./format');

/*
 * Which of one participant's sessions count as complete, and what that means for session feedback.
 * Used by the console's certificate list and by the participant app, so both follow the same rule.
 * `sessions` are session rows; `records` are that participant's attendance rows.
 */

const idsOf = (records, direction) => new Set(records.filter((r) => r.direction === direction).map((r) => r.session_id));
const slot = (s) => `${isoDate(s.session_date)} ${s.period}`;
const start = (s) => String(s.start_time ?? '');

/**
 * Sessions the participant checked in to and then checked out of: on the session itself, or on a later one in the
 * same morning or afternoon (attendance recorded by staff puts a period's check-out on its last session).
 */
function completedSessionIds(sessions, records) {
    const ins = idsOf(records, 'in');
    const outs = idsOf(records, 'out');
    return new Set(sessions
        .filter((s) => ins.has(s.id) && sessions.some((o) => outs.has(o.id) && slot(o) === slot(s) && start(o) >= start(s)))
        .map((s) => s.id));
}

/**
 * Feedback is owed for each completed session that has a form; an incomplete session cannot be rated.
 *   ratable: ids of held sessions with a feedback form      rated: ids of sessions already rated
 * done: false while nothing was attended, or when every attended session with a form was left incomplete.
 */
function feedbackProgress({ sessions, records, ratable, rated }) {
    const ins = idsOf(records, 'in');
    const completed = completedSessionIds(sessions, records);
    const checkedIn = [...ratable].filter((id) => ins.has(id));
    // a session already rated stays counted, so ratings given before this rule are not lost
    const due = checkedIn.filter((id) => completed.has(id) || rated.has(id));
    const attendedAny = sessions.some((s) => ins.has(s.id));
    const done = attendedAny && (checkedIn.length === 0 || (due.length > 0 && due.every((id) => rated.has(id))));
    return { checkedIn, due, done };
}

module.exports = { completedSessionIds, feedbackProgress };
