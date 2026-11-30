/**
 * Dates the way the web console shows them, in Philippine time.
 */
const TZ = 'Asia/Manila';

const parts = (d, options) => Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: TZ, ...options }).formatToParts(new Date(d)).map((p) => [p.type, p.value]),
);

/** 2025-06-17 */
function isoDate(d) {
    if (!d) return null;
    if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)) return d;
    const p = parts(d, { year: 'numeric', month: '2-digit', day: '2-digit' });
    return `${p.year}-${p.month}-${p.day}`;
}

/** 2025-06-17 08:30 */
function stamp(d) {
    if (!d) return '';
    const p = parts(d, { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
}

/** Jun 17, 2025 */
function shortDate(d) {
    if (!d) return '';
    return new Intl.DateTimeFormat('en-US', { timeZone: TZ, month: 'short', day: '2-digit', year: 'numeric' }).format(new Date(d));
}

/** 8:30 AM */
function clock(d) {
    if (!d) return '';
    return new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' }).format(new Date(d));
}

/** Today / Yesterday / 3 days ago / 2 weeks ago / Never */
function relativeDay(d) {
    if (!d) return 'Never';
    const days = Math.floor((Date.parse(isoDate(new Date())) - Date.parse(isoDate(d))) / 86400000);
    if (days <= 0) return 'Today';
    if (days === 1) return 'Yesterday';
    if (days < 14) return `${days} days ago`;
    if (days < 60) return `${Math.floor(days / 7)} weeks ago`;
    return shortDate(d);
}

/** 5 min ago / 3 hours ago / Yesterday / Jun 17, 2025 (for notifications and messages) */
function relativeTime(d) {
    if (!d) return '';
    const mins = Math.floor((Date.now() - new Date(d).getTime()) / 60000);
    if (mins < 1) return 'Just now';
    if (mins < 60) return `${mins} min ago`;
    if (mins < 24 * 60) return `${Math.floor(mins / 60)} hour${mins < 120 ? '' : 's'} ago`;
    return relativeDay(d);
}

const fullName = (u) => (u ? [u.first_name, u.middle_name, u.last_name].filter(Boolean).join(' ') : '');

module.exports = { TZ, isoDate, stamp, shortDate, clock, relativeDay, relativeTime, fullName };
