import { useEffect, useState } from 'react';
import { Button, Field, Icon, Modal, inputCls } from '../ui';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../lib/api';

const Problem = ({ text }) => (
  <p role="alert" className="flex items-center gap-2 rounded-xl bg-red-50 px-3.5 py-2.5 text-[13px] text-danger ring-1 ring-red-200"><Icon name="alert" size={15} />{text}</p>
);

/** The signed-in person's own details. The email is the sign-in name, so it is shown but not changed here. */
export function ProfileModal({ onClose, onSaved }) {
  const { user, login } = useAuth();
  const [form, setForm] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  useEffect(() => {
    let live = true;
    api('/users/verify')
      .then(({ user: u }) => { if (live) setForm({ firstName: u.first_name ?? '', middleName: u.middle_name ?? '', lastName: u.last_name ?? '', contact: u.contact ?? '', email: u.email }); })
      .catch((err) => { if (live) setError(err.message); });
    return () => { live = false; };
  }, []);

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      const { session } = await api('/users/me', { method: 'PUT', body: form });
      login({ ...user, ...session });
      onSaved?.();
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <Modal title="Edit details" subtitle={[user?.role, user?.agencyName].filter(Boolean).join(' · ')} onClose={onClose} width={520}
      footer={<><span /><div className="flex gap-2"><Button variant="secondary" onClick={onClose}>Cancel</Button><Button disabled={busy || !form?.firstName.trim() || !form?.lastName.trim()} onClick={save}>{busy ? 'Saving…' : 'Save'}</Button></div></>}>
      <div className="space-y-4 pb-2">
        {error && <Problem text={error} />}
        {!form && !error && <p className="text-[13px] text-ink-500">Loading your details…</p>}
        {form && (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="First name"><input className={inputCls} value={form.firstName} onChange={(e) => set({ firstName: e.target.value })} /></Field>
              <Field label="Last name"><input className={inputCls} value={form.lastName} onChange={(e) => set({ lastName: e.target.value })} /></Field>
              <Field label="Middle name"><input className={inputCls} value={form.middleName} onChange={(e) => set({ middleName: e.target.value })} /></Field>
              <Field label="Contact number"><input className={inputCls} value={form.contact} onChange={(e) => set({ contact: e.target.value })} /></Field>
            </div>
            <Field label="Email address" hint="You sign in with this. A Super Administrator or your agency administrator manages it."><input className={`${inputCls} opacity-70`} value={form.email} readOnly /></Field>
          </>
        )}
      </div>
    </Modal>
  );
}

export function PasswordModal({ onClose }) {
  const { user, login } = useAuth();
  const [form, setForm] = useState({ current: '', next: '', confirm: '' });
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (patch) => { setForm((f) => ({ ...f, ...patch })); setError(''); };

  const save = async () => {
    if (form.next.length < 8) return setError('Use at least 8 characters.');
    if (form.next !== form.confirm) return setError('The two new passwords do not match.');
    setBusy(true);
    try {
      const { session } = await api('/users/change-password', { method: 'POST', body: { current: form.current, next: form.next } });
      if (session) login({ ...user, ...session });
      setDone(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const input = (key, label, auto) => (
    <Field label={label}><input type={show ? 'text' : 'password'} autoComplete={auto} className={inputCls} value={form[key]} onChange={(e) => set({ [key]: e.target.value })} /></Field>
  );

  return (
    <Modal title="Change password" subtitle="Your other browsers and phones are signed out" onClose={onClose} width={440}
      footer={done ? <><span /><Button onClick={onClose}>Done</Button></> : <><span /><div className="flex gap-2"><Button variant="secondary" onClick={onClose}>Cancel</Button><Button disabled={busy || !form.current || !form.next || !form.confirm} onClick={save}>{busy ? 'Saving…' : 'Change password'}</Button></div></>}>
      <div className="space-y-4 pb-2">
        {done ? (
          <p className="flex items-center gap-2 rounded-xl bg-emerald-50 px-3.5 py-3 text-[13px] text-emerald-900"><Icon name="check" size={15} />Your password is changed.</p>
        ) : (
          <>
            {error && <Problem text={error} />}
            {input('current', 'Current password', 'current-password')}
            {input('next', 'New password (at least 8 characters)', 'new-password')}
            {input('confirm', 'Confirm new password', 'new-password')}
            <label className="flex cursor-pointer select-none items-center gap-2.5 text-[13px] text-ink-600">
              <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} className="h-4 w-4 rounded accent-brand-600" />
              Show passwords
            </label>
          </>
        )}
      </div>
    </Modal>
  );
}
