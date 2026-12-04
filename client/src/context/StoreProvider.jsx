import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StoreContext } from './storeContext';
import { useAuth } from './AuthContext';
import { api } from '../lib/api';
import { readUpload, withFileUrls } from '../lib/files';
import { completeBrand } from '../lib/brand';

/**
 * The agency workspace of the signed-in person, from GET /api/workspace/state.
 * The setters keep the shape the pages already use: each change shows at once, is sent to the server,
 * and the server's answer (the fresh state) replaces it. If the server refuses, the toast says why and
 * the stored state comes back.
 *
 * The activity open in the activity workspace (sessions, staffing, resources, documents, attendance, feedback,
 * outputs, reentry plans, certificates, reports) comes from GET /api/workspace/activities/:id/workspace.
 * `openActivity(id)` loads it; its actions send the change and take the fresh workspace from the answer.
 */

const EMPTY = {
  profile: { name: '', shortName: '', mission: '', vision: '', values: '', mandate: '', description: '', region: '', contact: '' },
  brand: null, logo: null, cover: null, followers: 0,
  categories: [], partners: [], fundingSources: [], activityTypes: [], budgetCategories: [],
  activities: [], details: {}, activityPartners: {}, published: {}, plans: [], items: [], annual: 0,
  people: [], invites: [], notifications: [], analytics: {},
};
export const EMPTY_DETAILS = {
  description: '', funding: '', lead: '', agencies: '', audience: 'participants', topics: '', documentation: '',
  objectives: [], outcomes: [], programFlow: null,
};
const EMPTY_WS = {
  activityId: null, joinCode: '', days: [], sessions: [], staffDays: [], staffOptions: [], resources: [], documents: [],
  attendanceSheets: [], attendance: [], feedbackForms: [], feedback: { stats: {}, comments: [], responses: [], questions: [] },
  outputs: [], reentry: [], reports: [], myRoles: [],
  certificates: { mode: 'auto', template: null, minAttendance: 80, rules: { feedback: true, reentry: true, output: true, auto: true }, rows: [] },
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

  // The activity open in the activity workspace
  const [ws, setWs] = useState(EMPTY_WS);
  const [wsReady, setWsReady] = useState(false);
  const wsLatest = useRef(ws);
  wsLatest.current = ws;

  const load = useCallback(() => api('/workspace/state')
    .then((s) => { setData(s); setBrand(null); setLogo(undefined); setCover(undefined); setReady(true); })
    .catch((err) => { notify?.(err.message, 'error'); setReady(true); }), [notify]);

  // Load the workspace when someone signs in to an agency; forget it when they sign out
  const userId = user?.id;
  useEffect(() => {
    if (!inAgency) { setData(EMPTY); setReady(false); setWs(EMPTY_WS); return; }
    load();
  }, [inAgency, userId, load]);

  /** Sends a change. `keys` limits which parts of the answer replace local state (so typing elsewhere is never overwritten). */
  const send = useCallback(async (path, method, body, keys) => {
    try {
      const res = await api(`/workspace${path}`, { method, body });
      setData((d) => (keys ? { ...d, ...Object.fromEntries(keys.map((k) => [k, res[k]])) } : { ...d, ...res }));
      return res;
    } catch (err) {
      notify?.(err.message, 'error');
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
    return send('/profile', 'PUT', next, ['profile', 'partners']);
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
  /** What was spent on a budget line: { actual, actualDate, remarks, receiptFile } (a chosen File, uploaded as a Receipt document). */
  const recordActual = useCallback(async (id, { actual, actualDate, remarks, receiptFile }) => {
    let receipt;
    if (receiptFile) {
      try { receipt = await readUpload(receiptFile); } catch (err) { notify?.(err.message, 'error'); return false; }
    }
    local('items', latest.current.items.map((i) => (i.id === id ? { ...i, actual, actualDate, remarks } : i)));
    return !!(await send(`/budget-items/${id}/actual`, 'PUT', { actual, actualDate, remarks, receipt }, ['items']));
  }, [local, send, notify]);

  /* ── activities ── */

  const createActivity = useCallback(async (act, budget, det, partnerRows) => {
    const res = await send('/activities', 'POST', { activity: act, budget, details: det, partners: partnerRows });
    return res?.created ?? null;
  }, [send]);

  const updateActivity = useCallback((id, patch) => {
    local('activities', latest.current.activities.map((a) => (a.id === id ? { ...a, ...patch } : a)));
    later(`activity:${id}`, () => {
      const a = latest.current.activities.find((x) => x.id === id);
      // status is left out on purpose: it changes only through setActivityStatus
      if (a) send(`/activities/${id}`, 'PATCH', { title: a.title, venue: a.venue, capacity: a.capacity }, ['activities']);
    });
  }, [local, later, send]);

  /** 'Automatic' (follows the dates), or Upcoming / Ongoing / Completed set by hand, or Draft / Cancelled. */
  const setActivityStatus = useCallback(async (id, status) => !!(await send(`/activities/${id}`, 'PATCH', { status }, ['activities'])), [send]);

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

  /* ── inside one activity ── */

  const openActivity = useCallback(async (id) => {
    if (wsLatest.current.activityId !== id) { setWs({ ...EMPTY_WS, activityId: id }); setWsReady(false); }
    try {
      const res = withFileUrls(await api(`/workspace/activities/${id}/workspace`));
      setWs((cur) => (cur.activityId === id ? res : cur));
    } catch (err) {
      notify?.(err.message, 'error');
    }
    setWsReady(true);
  }, [notify]);

  /** Sends a change inside the open activity. Its fresh workspace replaces the local one, except the `keep` parts being typed in. */
  const sendWs = useCallback(async (path, method, body, keep = []) => {
    const id = wsLatest.current.activityId;
    if (id == null) return null;
    try {
      const res = withFileUrls(await api(`/workspace/activities/${id}${path}`, { method, body }));
      setWs((cur) => (cur.activityId === id ? { ...res, ...Object.fromEntries(keep.map((k) => [k, cur[k]])) } : cur));
      return res;
    } catch (err) {
      notify?.(err.message, 'error');
      return null;
    }
  }, [notify]);
  const patchWs = useCallback((key, fn) => setWs((cur) => ({ ...cur, [key]: fn(cur[key]) })), []);

  // Changes being typed are sent once typing pauses; flushWs sends the pending ones right away (before a status change).
  const pending = useRef({});
  const laterWs = useCallback((key, fn, ms = 700) => {
    clearTimeout(pending.current[key]?.t);
    pending.current[key] = { fn, t: setTimeout(() => { delete pending.current[key]; fn(); }, ms) };
  }, []);
  const flushWs = useCallback((prefix) => Promise.all(Object.keys(pending.current).filter((k) => k.startsWith(prefix)).map((k) => {
    const { fn, t } = pending.current[k];
    clearTimeout(t);
    delete pending.current[k];
    return fn();
  })), []);

  const uploads = useCallback(async (files) => {
    try {
      return await Promise.all(files.map((f) => readUpload(f)));
    } catch (err) {
      notify?.(err.message, 'error');
      return null;
    }
  }, [notify]);

  // Days (adding or removing one changes the activity's dates, so the activity list is reloaded too)
  const addDay = useCallback(async (date) => { const res = await sendWs('/days', 'POST', { date }); if (res) load(); return !!res; }, [sendWs, load]);
  const removeDay = useCallback(async (date) => { const res = await sendWs(`/days/${date}`, 'DELETE'); if (res) load(); return !!res; }, [sendWs, load]);

  // Sessions and their materials
  const saveSession = useCallback((s) => (typeof s.id === 'number'
    ? sendWs(`/sessions/${s.id}`, 'PATCH', s)
    : sendWs('/sessions', 'POST', s)), [sendWs]);
  const deleteSession = useCallback((id) => sendWs(`/sessions/${id}`, 'DELETE'), [sendWs]);
  const addMaterial = useCallback(async (sessionId, file) => {
    const [upload] = (await uploads([file])) ?? [];
    return upload ? sendWs(`/sessions/${sessionId}/materials`, 'POST', { file: upload }) : null;
  }, [sendWs, uploads]);
  const removeMaterial = useCallback((id) => sendWs(`/materials/${id}`, 'DELETE'), [sendWs]);

  // Staffing
  const assignStaff = useCallback((day, person) => sendWs('/staff', 'POST', { day, ...person }), [sendWs]);
  const updateStaff = useCallback((id, patch) => sendWs(`/staff/${id}`, 'PATCH', patch), [sendWs]);
  const removeStaff = useCallback((id) => sendWs(`/staff/${id}`, 'DELETE'), [sendWs]);

  // Resources and documents
  const addResource = useCallback((r) => sendWs('/resources', 'POST', r), [sendWs]);
  const removeResource = useCallback((id) => sendWs(`/resources/${id}`, 'DELETE'), [sendWs]);
  const uploadDocument = useCallback(async (type, file) => {
    const [upload] = (await uploads([file])) ?? [];
    return upload ? sendWs('/documents', 'POST', { type, file: upload }) : null;
  }, [sendWs, uploads]);
  const deleteDocument = useCallback((id) => sendWs(`/documents/${id}`, 'DELETE'), [sendWs]);

  // Attendance
  const attachSheets = useCallback(async ({ day, covers, note, files }) => {
    const list = await uploads(files);
    return list ? sendWs('/attendance-sheets', 'POST', { day, covers, note, files: list }) : null;
  }, [sendWs, uploads]);
  const recordAttendance = useCallback((entry) => sendWs('/attendance', 'POST', entry), [sendWs]);

  /**
   * Feedback forms are edited in place, so the local copy stays as typed and saves run one after another.
   * New forms and questions carry temporary ids until the server gives them theirs; `key` keeps the inputs mounted.
   */
  const realIds = useRef({ forms: {}, questions: {} });
  const formsQueue = useRef(Promise.resolve());
  const saveForms = useCallback(() => {
    formsQueue.current = formsQueue.current.then(async () => {
      const map = realIds.current;
      const forms = wsLatest.current.feedbackForms.map((f) => ({
        id: map.forms[f.id] ?? f.id, day: f.day,
        questions: f.questions.map(({ key: _key, ...q }) => ({ ...q, id: map.questions[q.id] ?? q.id })),
      }));
      const res = await sendWs('/feedback-forms', 'PUT', { forms }, ['feedbackForms']);
      if (!res?.idMap) return;
      Object.assign(map.forms, res.idMap.forms);
      Object.assign(map.questions, res.idMap.questions);
      patchWs('feedbackForms', (list) => list.map((f) => ({
        ...f, key: f.key ?? f.id, id: map.forms[f.id] ?? f.id,
        questions: f.questions.map((q) => (map.questions[q.id] != null ? { ...q, key: q.key ?? q.id, id: map.questions[q.id] } : q)),
      })));
    });
    return formsQueue.current;
  }, [sendWs, patchWs]);
  const setFeedbackForms = useCallback((update) => {
    patchWs('feedbackForms', (list) => resolve(update, list));
    laterWs('forms', saveForms);
  }, [patchWs, laterWs, saveForms]);

  const remindReentry = useCallback(() => sendWs('/reentry/remind', 'POST'), [sendWs]);

  // Certificates: the settings are edited in place (kept as typed), the eligibility rows come from the server
  const setCertificateSettings = useCallback((patch) => {
    patchWs('certificates', (c) => ({ ...c, ...patch }));
    laterWs('certificates', async () => {
      const { mode, template, minAttendance, rules } = wsLatest.current.certificates;
      const id = wsLatest.current.activityId;
      const res = await sendWs('/certificates/settings', 'PUT', { mode, template, minAttendance, rules }, ['certificates']);
      if (res && wsLatest.current.activityId === id) patchWs('certificates', (c) => ({ ...res.certificates, mode: c.mode, template: c.template, minAttendance: c.minAttendance, rules: c.rules }));
    }, 600);
  }, [patchWs, laterWs, sendWs]);
  const releaseCertificates = useCallback(async (userIds) => { await flushWs('certificates'); return sendWs('/certificates/release', 'POST', { userIds }); }, [flushWs, sendWs]);
  const attachCertificate = useCallback(async (userId, file) => {
    const [upload] = (await uploads([file])) ?? [];
    return upload ? sendWs('/certificates/file', 'POST', { userId, file: upload }) : null;
  }, [sendWs, uploads]);

  // Reports: versions are stored; section text is edited in place and saved once typing pauses
  const createReport = useCallback((snapshot, sections) => sendWs('/reports', 'POST', { snapshot, sections: sections.map(({ id, title, text }) => ({ id, title, text })) }), [sendWs]);
  const editReportSection = useCallback((reportId, key, text, edited = true) => {
    patchWs('reports', (list) => list.map((r) => (r.id === reportId ? { ...r, sections: r.sections.map((s) => (s.id === key ? { ...s, text, edited } : s)) } : r)));
    laterWs(`report:${reportId}:${key}`, () => sendWs(`/reports/${reportId}/sections/${key}`, 'PUT', { text, edited }, ['reports']));
  }, [patchWs, laterWs, sendWs]);
  const setReportStatus = useCallback(async (reportId, status) => {
    await flushWs(`report:${reportId}:`);
    return sendWs(`/reports/${reportId}`, 'PATCH', { status });
  }, [flushWs, sendWs]);

  const fundingNames = useMemo(() => data.fundingSources.filter((f) => !f.archived).map((f) => f.name), [data.fundingSources]);
  const allFundingNames = useMemo(() => data.fundingSources.map((f) => f.name), [data.fundingSources]);
  const savedBrand = useMemo(() => completeBrand(data.brand), [data.brand]);
  const brand = brandPreview ?? savedBrand;
  const logo = logoPreview === undefined ? data.logo : logoPreview;
  const cover = coverPreview === undefined ? data.cover : coverPreview;

  const value = useMemo(() => ({
    ready, reload: load, notify,
    activities: data.activities, items: data.items, plans: data.plans, published: data.published, annual: data.annual,
    activityTypes: data.activityTypes, budgetCategories: data.budgetCategories,
    people: data.people, invitePerson, invites: data.invites, setInvites, notifications: data.notifications, setNotifications,
    analytics: data.analytics ?? {}, followers: data.followers ?? 0,
    // the open activity
    ws, wsReady, openActivity,
    sessions: ws.sessions, staffDays: ws.staffDays, documents: ws.documents, resources: ws.resources, feedbackForms: ws.feedbackForms,
    attendanceSheets: ws.attendanceSheets, reports: ws.reports,
    addDay, removeDay, saveSession, deleteSession, addMaterial, removeMaterial, assignStaff, updateStaff, removeStaff,
    addResource, removeResource, uploadDocument, deleteDocument, attachSheets, recordAttendance, setFeedbackForms, remindReentry,
    setCertificateSettings, releaseCertificates, attachCertificate, createReport, editReportSection, setReportStatus,
    details: data.details, getDetails, setDetails, restoreDetails, updateActivity, setActivityStatus,
    profile: data.profile, setProfile, brand, setBrand, logo, setLogo, cover, setCover, saveBranding,
    categories: data.categories, setCategories,
    partners: data.partners, setPartners, addPartner, fundingSources: data.fundingSources, setFundingSources, renameFunding, fundingNames, allFundingNames,
    partnersOf, setPartnersOf,
    addItem, removeItem, recordActual, addPlan, removePlan, setEventPublished, setAnnual, createActivity,
  }), [ready, load, notify, data, invitePerson, setInvites, setNotifications, ws, wsReady, openActivity,
    addDay, removeDay, saveSession, deleteSession, addMaterial, removeMaterial, assignStaff, updateStaff, removeStaff,
    addResource, removeResource, uploadDocument, deleteDocument, attachSheets, recordAttendance, setFeedbackForms, remindReentry,
    setCertificateSettings, releaseCertificates, attachCertificate, createReport, editReportSection, setReportStatus,
    getDetails, setDetails, restoreDetails, updateActivity, setActivityStatus, setProfile, brand, logo, cover, saveBranding, setCategories, setPartners, addPartner, setFundingSources,
    renameFunding, fundingNames, allFundingNames, partnersOf, setPartnersOf, addItem, removeItem, recordActual, addPlan, removePlan, setEventPublished, setAnnual, createActivity]);

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}
