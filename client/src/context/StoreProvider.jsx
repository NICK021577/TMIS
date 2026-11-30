import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StoreContext } from './storeContext';
import { useAuth } from './AuthContext';
import { api } from '../lib/api';
import { DOCUMENTS, EMPTY_DETAILS, FEEDBACK_FORM, RESOURCES, SESSIONS, STAFF_DAYS } from '../data/workspaceData';
import { BRAND_PRESETS } from '../lib/brand';

/**
 * The agency workspace of the signed-in person, from GET /api/workspace/state.
 * The setters keep the shape the pages already use: each change shows at once, is sent to the server,
 * and the server's answer (the fresh state) replaces it. If the server refuses, the toast says why and
 * the stored state comes back.
 *
 * Still local (demo content, not stored yet): the activity workspace's sessions, staffing, documents,
 * resources, feedback forms, reports and attendance sheets.
 */

const DEFAULT_BRAND = { preset: 'unifyle', ...BRAND_PRESETS[0], tint: false };
const EMPTY = {
  profile: { name: '', shortName: '', mission: '', vision: '', values: '', mandate: '', description: '', region: '', contact: '' },
  brand: null, logo: null, cover: null,
  categories: [], partners: [], fundingSources: [], activityTypes: [], budgetCategories: [],
  activities: [], details: {}, activityPartners: {}, published: {}, plans: [], items: [], annual: 0,
  people: [], invites: [], notifications: [],
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const resolve = (update, current) => (typeof update === 'function' ? update(current) : update);

/** What changed between two lists of rows with ids. */
function diff(prev, next) {
  const before = new Map(prev.map((x) => [x.id, x]));
  const after = new Set(next.map((x) => x.id));
  return {
    added: next.filter((x) => !before.has(x.id)),
    changed: next.filter((x) => before.has(x.id) && !same(before.get(x.id), x)).map((x) => [before.get(x.id), x]),
    removed: prev.filter((x) => !after.has(x.id)),
  };
}

export function StoreProvider({ children, notify }) {
  const { user } = useAuth();
  const inAgency = !!user && user.role !== 'Super Admin';
  const [data, setData] = useState(EMPTY);
  const [ready, setReady] = useState(false);
  const latest = useRef(data);
  latest.current = data;

  // Live branding preview (Settings → Branding); saved only when the admin presses Save
  const [brandPreview, setBrand] = useState(null);
  const [logoPreview, setLogo] = useState(undefined);
  const [coverPreview, setCover] = useState(undefined);

  // Activity workspace content that is not stored on the server yet (the same demo content for every activity)
  const [sessions, setSessions] = useState(SESSIONS);
  const [documents, setDocuments] = useState(DOCUMENTS);
  const [resources, setResources] = useState(RESOURCES);
  const [staffDays, setStaffDays] = useState(STAFF_DAYS);
  const [reports, setReports] = useState({});
  const [attendanceSheets, setAttendanceSheets] = useState({ 1: [{ id: 1, file: 'Day1_AM_signed_attendance_sheet.pdf', size: '640 KB', mime: 'application/pdf', day: 1, covers: 'AM', note: 'Signed sheet from the registration desk', uploaded: 'Jun 17, 2025' }] });
  const [feedbackForms, setFeedbackForms] = useState([{ id: 1, day: 1, questions: FEEDBACK_FORM }, { id: 2, day: 2, questions: FEEDBACK_FORM.map((q) => ({ ...q })) }]);

  const load = useCallback(() => api('/workspace/state')
    .then((s) => { setData(s); setBrand(null); setLogo(undefined); setCover(undefined); setReady(true); })
    .catch((err) => { notify?.(err.message); setReady(true); }), [notify]);

  // Load the workspace when someone signs in to an agency; forget it when they sign out
  const userId = user?.id;
  useEffect(() => {
    if (!inAgency) { setData(EMPTY); setReady(false); return; }
    load();
  }, [inAgency, userId, load]);

  /** Sends a change. `keys` limits which parts of the answer replace local state (so typing elsewhere is never overwritten). */
  const send = useCallback(async (path, method, body, keys) => {
    try {
      const res = await api(`/workspace${path}`, { method, body });
      setData((d) => (keys ? { ...d, ...Object.fromEntries(keys.map((k) => [k, res[k]])) } : { ...d, ...res }));
      return res;
    } catch (err) {
      notify?.(err.message);
      load();
      return null;
    }
  }, [notify, load]);

  /** Shows the change at once (optimistic), then sends it. */
  const local = useCallback((key, value) => setData((d) => ({ ...d, [key]: value })), []);

  // Changes typed into a field are sent once typing pauses
  const timers = useRef({});
  const later = useCallback((key, fn, ms = 600) => {
    clearTimeout(timers.current[key]);
    timers.current[key] = setTimeout(fn, ms);
  }, []);

  /* ── settings lists ── */

  const setCategories = useCallback((update) => {
    const prev = latest.current.categories;
    const next = resolve(update, prev);
    local('categories', next);
    const { added, changed } = diff(prev, next);
    added.forEach((c) => send('/categories', 'POST', { name: c.name }, ['categories']));
    changed.forEach(([, c]) => send(`/categories/${c.id}`, 'PATCH', { name: c.name, archived: c.archived }, ['categories']));
  }, [local, send]);

  const setPartners = useCallback((update) => {
    const prev = latest.current.partners;
    const next = resolve(update, prev);
    local('partners', next);
    diff(prev, next).changed.forEach(([, p]) => send(`/partners/${p.id}`, 'PATCH', { name: p.name, type: p.type, archived: p.archived }, ['partners', 'activityPartners']));
  }, [local, send]);

  /** Adds a partner by name, or reuses the one that already has that name. Resolves to the partner's id. */
  const addPartner = useCallback(async (name, type) => {
    const clean = name.trim();
    const found = latest.current.partners.find((p) => p.name.toLowerCase() === clean.toLowerCase());
    if (found && !found.archived) return found.id;
    const res = await send('/partners', 'POST', { name: clean, type }, ['partners']);
    return res?.created ?? null;
  }, [send]);

  const setFundingSources = useCallback((update) => {
    const prev = latest.current.fundingSources;
    const next = resolve(update, prev);
    local('fundingSources', next);
    const { added, changed } = diff(prev, next);
    added.forEach((f) => send('/funding-sources', 'POST', { name: f.name, partnerId: f.partnerId }, ['fundingSources']));
    changed.forEach(([, f]) => send(`/funding-sources/${f.id}`, 'PATCH', { name: f.name, partnerId: f.partnerId, archived: f.archived }, ['fundingSources']));
  }, [local, send]);

  /** Renaming a funding source also renames it on every budget item, plan and activity (they point to it by id). */
  const renameFunding = useCallback((id, name) => {
    local('fundingSources', latest.current.fundingSources.map((f) => (f.id === id ? { ...f, name } : f)));
    send(`/funding-sources/${id}`, 'PATCH', { name });
  }, [local, send]);

  /* ── agency profile and branding ── */

  const setProfile = useCallback((update) => {
    const next = resolve(update, latest.current.profile);
    local('profile', next);
    send('/profile', 'PUT', next, ['profile', 'partners']);
  }, [local, send]);

  /** Saves Settings → Branding: name, description, colors, logo and cover (data URL = new image, null = removed). */
  const saveBranding = useCallback(async ({ name, description, brand, logo, cover }) => {
    const res = await send('/branding', 'PUT', { name, description, brand, logo, cover }, ['profile', 'brand', 'logo', 'cover']);
    if (res) { setBrand(null); setLogo(undefined); setCover(undefined); }
    return !!res;
  }, [send]);

  /* ── calendar and budget ── */

  const addPlan = useCallback((plan) => send('/plans', 'POST', plan, ['plans', 'published']), [send]);
  const removePlan = useCallback((id) => {
    if (id == null) return;
    local('plans', latest.current.plans.filter((p) => p.id !== id));
    send(`/plans/${id}`, 'DELETE', undefined, ['plans', 'published']);
  }, [local, send]);
  const setEventPublished = useCallback((key, value) => {
    local('published', { ...latest.current.published, [key]: value });
    send('/published', 'PUT', { key, value }, ['published']);
  }, [local, send]);
  const setAnnual = useCallback((amount) => {
    local('annual', amount);
    send('/annual', 'PUT', { amount }, ['annual']);
  }, [local, send]);

  const addItem = useCallback((item) => send('/budget-items', 'POST', item, ['items']), [send]);
  const removeItem = useCallback((id) => {
    local('items', latest.current.items.filter((i) => i.id !== id));
    send(`/budget-items/${id}`, 'DELETE', undefined, ['items']);
  }, [local, send]);
  const recordActual = useCallback((id, patch) => {
    local('items', latest.current.items.map((i) => (i.id === id ? { ...i, ...patch } : i)));
    send(`/budget-items/${id}/actual`, 'PUT', { actual: patch.actual, actualDate: patch.actualDate }, ['items']);
  }, [local, send]);

  /* ── activities ── */

  const createActivity = useCallback(async (act, budget, det, partnerRows) => {
    const res = await send('/activities', 'POST', { activity: act, budget, details: det, partners: partnerRows });
    return res?.created ?? null;
  }, [send]);

  const updateActivity = useCallback((id, patch) => {
    local('activities', latest.current.activities.map((a) => (a.id === id ? { ...a, ...patch } : a)));
    later(`activity:${id}`, () => {
      const a = latest.current.activities.find((x) => x.id === id);
      if (a) send(`/activities/${id}`, 'PATCH', { title: a.title, venue: a.venue, status: a.status, capacity: a.capacity }, ['activities']);
    });
  }, [local, later, send]);

  const getDetails = useCallback((a) => ({ ...EMPTY_DETAILS, ...(data.details[a.id] ?? {}) }), [data.details]);
  const saveDetailsLater = useCallback((id) => later(`details:${id}`, () => {
    send(`/activities/${id}/details`, 'PUT', { ...EMPTY_DETAILS, ...(latest.current.details[id] ?? {}) }, []);
  }), [later, send]);
  const setDetails = useCallback((id, patch) => {
    local('details', { ...latest.current.details, [id]: { ...EMPTY_DETAILS, ...(latest.current.details[id] ?? {}), ...patch } });
    saveDetailsLater(id);
  }, [local, saveDetailsLater]);
  /** Puts back the details saved before editing started (Cancel in the activity workspace). */
  const restoreDetails = useCallback((id, snap) => {
    local('details', { ...latest.current.details, [id]: snap ?? { ...EMPTY_DETAILS } });
    saveDetailsLater(id);
  }, [local, saveDetailsLater]);

  const partnersOf = useCallback((activityId) => data.activityPartners[activityId] ?? [], [data.activityPartners]);
  const setPartnersOf = useCallback((activityId, update) => {
    const next = resolve(update, latest.current.activityPartners[activityId] ?? []);
    local('activityPartners', { ...latest.current.activityPartners, [activityId]: next });
    later(`partners:${activityId}`, () => send(`/activities/${activityId}/partners`, 'PUT', { partners: next }, ['activityPartners']), 300);
  }, [local, later, send]);

  /* ── participants ── */

  /** Adds someone to the registry (and the activity). Resolves to 'invited', 'exists', or null when it failed. */
  const invitePerson = useCallback(async ({ email, category, activityId }) => {
    const res = await send('/participants/invite', 'POST', { email: email.trim(), category, activityId }, ['people', 'activities']);
    return res?.result ?? null;
  }, [send]);

  const setInvites = useCallback((update) => {
    const prev = latest.current.invites;
    const next = resolve(update, prev);
    local('invites', next);
    const { added, removed } = diff(prev, next);
    added.forEach((i) => send('/invites', 'POST', { code: i.code, category: i.category, expires: i.expires, limit: i.limit }, ['invites']));
    removed.forEach((i) => send(`/invites/${i.id}`, 'DELETE', undefined, ['invites']));
  }, [local, send]);

  const setNotifications = useCallback((update) => {
    const prev = latest.current.notifications;
    const next = resolve(update, prev);
    local('notifications', next);
    const ids = diff(prev, next).changed.filter(([a, b]) => !a.read && b.read).map(([, b]) => b.id);
    if (ids.length) send('/notifications/read', 'PUT', { ids }, ['notifications']);
  }, [local, send]);

  const fundingNames = useMemo(() => data.fundingSources.filter((f) => !f.archived).map((f) => f.name), [data.fundingSources]);
  const allFundingNames = useMemo(() => data.fundingSources.map((f) => f.name), [data.fundingSources]);
  const brand = brandPreview ?? data.brand ?? DEFAULT_BRAND;
  const logo = logoPreview === undefined ? data.logo : logoPreview;
  const cover = coverPreview === undefined ? data.cover : coverPreview;

  const value = useMemo(() => ({
    ready, reload: load, notify,
    activities: data.activities, items: data.items, plans: data.plans, published: data.published, annual: data.annual,
    activityTypes: data.activityTypes, budgetCategories: data.budgetCategories,
    people: data.people, invitePerson, invites: data.invites, setInvites, notifications: data.notifications, setNotifications,
    sessions, setSessions, documents, setDocuments, resources, setResources, staffDays, setStaffDays, feedbackForms, setFeedbackForms,
    reports, setReports, attendanceSheets, setAttendanceSheets,
    details: data.details, getDetails, setDetails, restoreDetails, updateActivity,
    profile: data.profile, setProfile, brand, setBrand, logo, setLogo, cover, setCover, saveBranding,
    categories: data.categories, setCategories,
    partners: data.partners, setPartners, addPartner, fundingSources: data.fundingSources, setFundingSources, renameFunding, fundingNames, allFundingNames,
    partnersOf, setPartnersOf,
    addItem, removeItem, recordActual, addPlan, removePlan, setEventPublished, setAnnual, createActivity,
  }), [ready, load, notify, data, invitePerson, setInvites, setNotifications, sessions, documents, resources, staffDays, feedbackForms, reports, attendanceSheets,
    getDetails, setDetails, restoreDetails, updateActivity, setProfile, brand, logo, cover, saveBranding, setCategories, setPartners, addPartner, setFundingSources,
    renameFunding, fundingNames, allFundingNames, partnersOf, setPartnersOf, addItem, removeItem, recordActual, addPlan, removePlan, setEventPublished, setAnnual, createActivity]);

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}
