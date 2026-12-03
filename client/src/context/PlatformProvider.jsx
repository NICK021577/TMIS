import { useCallback, useEffect, useMemo, useState } from 'react';
import { PlatformContext } from './platformContext';
import { contactName } from '../data/platformData';
import { api } from '../lib/api';
import { CredentialsModal } from '../components/settings/UsersTab';
import { Button, Icon } from '../components/ui';

const OPEN = ['Pending', 'Under review', 'Needs info'];

/**
 * Platform console data (Super Admin), from GET /api/platform/state.
 * Every change goes to the server, which answers with the fresh state, so the pages always show what is stored.
 */
export function PlatformProvider({ children, notify }) {
  const [state, setState] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [credentials, setCredentials] = useState(null);   // { email, password, title } shown once

  const load = useCallback(() => api('/platform/state')
    .then((s) => { setState(s); setLoadError(''); })
    .catch((err) => setLoadError(err.message)), []);
  useEffect(() => { load(); }, [load]);

  /** Runs a change on the server, keeps the state it returns, and reports the outcome. Resolves true on success. */
  const run = useCallback(async (call, done) => {
    try {
      const res = await call();
      const { credentials: creds, ...next } = res;
      setState(next);
      if (creds) setCredentials({ ...creds, ...(typeof done === 'object' ? done : {}) });
      else if (typeof done === 'string') notify?.(done);
      return true;
    } catch (err) {
      notify?.(err.message);
      return false;
    }
  }, [notify]);

  const decideApplication = useCallback((app, status, reason) => run(
    () => api(`/platform/applications/${app.id}`, { method: 'PATCH', body: { status, reason } }),
    status === 'Approved'
      ? { title: `${app.acronym} workspace created`, subtitle: `Share these sign-in details with ${contactName(app)}, the first Agency Administrator`, name: contactName(app), agency: app.agency, template: state?.settings?.emails?.approved }
      : status === 'Rejected' ? 'Application rejected' : `Marked ${status}`,
  ).then((ok) => {
    // An administrator who already had an account keeps their password, so there is nothing to show
    if (ok && status === 'Approved') notify?.(`${app.agency} approved`);
    return ok;
  }), [run, notify, state]);

  const createAgency = useCallback((name, type, acronym, region) => run(
    () => api('/platform/agencies', { method: 'POST', body: { name, type, acronym, region } }),
    'Agency created without an application. Add its administrator from Accounts or the agency settings',
  ), [run]);

  const toggleSuspend = useCallback((agency) => run(
    () => api(`/platform/agencies/${agency.dbId}`, { method: 'PATCH', body: { status: agency.suspended ? 'active' : 'suspended' } }),
    agency.suspended ? 'Agency reactivated' : 'Agency suspended. Its users cannot sign in',
  ), [run]);

  const toggleAccount = useCallback((acc) => run(
    () => api(`/platform/users/${acc.id}`, { method: 'PATCH', body: { status: acc.status === 'Suspended' ? 'active' : 'suspended' } }),
    acc.status === 'Suspended' ? `${acc.name} reactivated` : `${acc.name} can no longer sign in`,
  ), [run]);

  const toggleMembership = useCallback((acc, agencyId) => {
    const m = acc.memberships.find((x) => x.agency === agencyId);
    if (!m) return Promise.resolve(false);
    const suspend = m.status !== 'Suspended';
    return run(
      () => api(`/platform/memberships/${m.id}`, { method: 'PATCH', body: { status: suspend ? 'suspended' : 'active' } }),
      suspend ? `${acc.name} can no longer open ${agencyId}` : `${acc.name} can open ${agencyId} again`,
    );
  }, [run]);

  const removeMembership = useCallback((acc, agencyId) => {
    const m = acc.memberships.find((x) => x.agency === agencyId);
    if (!m) return Promise.resolve(false);
    return run(() => api(`/platform/memberships/${m.id}`, { method: 'DELETE' }), `${acc.name} removed from ${agencyId}. The account is kept`);
  }, [run]);

  const resetPassword = useCallback((acc) => run(
    () => api(`/platform/users/${acc.id}/reset-password`, { method: 'POST' }),
    { title: 'Password reset', subtitle: `Share the new temporary password with ${acc.name}. They choose their own at the next sign-in` },
  ), [run]);

  const updateSettings = useCallback((patch, what) => run(
    () => api('/platform/settings', { method: 'PUT', body: { patch, what } }),
  ), [run]);

  /**
   * An application's document in the shape the document preview uses: { file, type, size, url (view), downloadUrl }.
   * The session cookie goes along with the request.
   */
  const documentOf = useCallback((app, doc, label) => {
    const base = `${import.meta.env.VITE_API_URL || '/api'}/platform/applications/${app.id}/documents/${doc.docId}`;
    return { file: doc.file, type: doc.kind || label, size: doc.size, uploaded: app.submitted, url: `${base}?inline=1`, downloadUrl: base };
  }, []);

  const value = useMemo(() => {
    const s = state ?? { applications: [], agencies: [], accounts: [], admins: [], audit: [], settings: {} };
    return {
      ...s,
      openApplications: s.applications.filter((a) => OPEN.includes(a.status)),
      decideApplication, createAgency, toggleSuspend, toggleAccount, toggleMembership, removeMembership, resetPassword, updateSettings, documentOf, reload: load, notify,
    };
  }, [state, decideApplication, createAgency, toggleSuspend, toggleAccount, toggleMembership, removeMembership, resetPassword, updateSettings, documentOf, load, notify]);

  // Pages read settings into their drafts when they open, so they wait for the first load
  if (!state) {
    return (
      <div className="grid min-h-screen place-items-center p-6">
        {loadError ? (
          <div className="max-w-sm space-y-4 text-center">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-red-50 text-danger"><Icon name="alert" size={20} /></span>
            <p className="text-sm text-ink-700">{loadError}</p>
            <Button onClick={load}>Try again</Button>
          </div>
        ) : (
          <p className="text-sm text-ink-500">Loading the platform console…</p>
        )}
      </div>
    );
  }

  return (
    <PlatformContext.Provider value={value}>
      {children}
      {credentials && (
        <CredentialsModal email={credentials.email} password={credentials.password} title={credentials.title} subtitle={credentials.subtitle} name={credentials.name} agency={credentials.agency} template={credentials.template} onClose={() => setCredentials(null)} />
      )}
    </PlatformContext.Provider>
  );
}
