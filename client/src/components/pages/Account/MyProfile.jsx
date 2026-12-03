import { useCallback, useEffect, useState } from 'react';
import { PageHeader, PageWrapper } from '../../layout/PageWrapper';
import { Avatar, Button, Callout, KeyValue, Panel, PanelTitle } from '../../ui';
import { PasswordModal, ProfileModal } from '../../modals/AccountModals';
import { useAuth } from '../../../context/AuthContext';
import { api } from '../../../lib/api';

const when = (value) => (value ? new Date(value).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
const empty = <span className="text-ink-400">Not filled in</span>;

/** The signed-in person's own account, for agency staff (/profile) and the platform console (/platform/profile). */
export default function MyProfile() {
  const { user } = useAuth();
  const [me, setMe] = useState(null);
  const [error, setError] = useState('');
  const [popup, setPopup] = useState(null); // 'details' or 'password'

  const load = useCallback(() => api('/users/verify')
    .then(({ user: u }) => { setMe(u); setError(''); })
    .catch((err) => setError(err.message)), []);
  useEffect(() => { load(); }, [load]);

  const name = me ? [me.first_name, me.middle_name, me.last_name].filter(Boolean).join(' ') : user?.name ?? '';

  return (
    <PageWrapper>
      <PageHeader eyebrow="Account" title="My profile" subtitle="Your own details and how you sign in." />
      {error && <div className="mb-4"><Callout tone="warn" icon="alert">{error}</Callout></div>}

      <Panel className="mb-4 flex flex-wrap items-center gap-4">
        <Avatar name={name || 'User'} size="lg" />
        <div className="min-w-0 flex-1">
          <strong className="block truncate text-lg font-medium text-ink-950">{name}</strong>
          <span className="block text-[13px] text-ink-500">{[user?.role, user?.agencyName].filter(Boolean).join(' · ')}</span>
          <span className="block truncate text-[13px] text-ink-500">{me?.email ?? user?.email}</span>
        </div>
      </Panel>

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
        <Panel>
          <PanelTitle title="Personal details" subtitle="Shown to the people you work with">
            <Button size="sm" icon="edit" disabled={!me} onClick={() => setPopup('details')}>Edit details</Button>
          </PanelTitle>
          {me ? (
            <KeyValue rows={[
              ['First name', me.first_name],
              ['Middle name', me.middle_name || empty],
              ['Last name', me.last_name],
              ['Contact number', me.contact || empty],
            ]} />
          ) : <p className="text-[13px] text-ink-500">Loading your details…</p>}
        </Panel>

        <Panel>
          <PanelTitle title="Sign-in and security" subtitle="Changing your password signs out your other browsers and phones">
            <Button size="sm" variant="secondary" icon="key" disabled={!me} onClick={() => setPopup('password')}>Change password</Button>
          </PanelTitle>
          {me ? (
            <KeyValue rows={[
              ['Sign-in email', me.email],
              ['Password', '••••••••'],
              ['Last sign-in', when(me.last_sign_in_at)],
              ['Account created', when(me.created_at)],
            ]} />
          ) : <p className="text-[13px] text-ink-500">Loading your details…</p>}
        </Panel>
      </div>

      {popup === 'details' && <ProfileModal onClose={() => setPopup(null)} onSaved={load} />}
      {popup === 'password' && <PasswordModal onClose={() => setPopup(null)} />}
    </PageWrapper>
  );
}
