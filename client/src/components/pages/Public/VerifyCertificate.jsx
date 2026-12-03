import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button, Field, Icon, Logo, inputCls } from '../../ui';
import { api } from '../../../lib/api';

/** Anyone holding a certificate can check it here. Route: /verify (no sign-in). */
export default function VerifyCertificate() {
  const [params] = useSearchParams();
  const [number, setNumber] = useState(params.get('no') ?? '');
  const [lastName, setLastName] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const check = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    setResult(null);
    try {
      setResult(await api('/public/certificates/verify', { method: 'POST', body: { number, lastName } }));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="grid min-h-screen place-items-center px-4 py-10">
      <div className="glass-panel w-full max-w-md rounded-[20px] p-7">
        <Logo />
        <h1 className="mt-5 text-[20px] font-medium text-ink-950">Check a certificate</h1>
        <p className="mt-1 text-[13px] text-ink-500">Type the number printed on the certificate and the holder’s last name.</p>
        <form onSubmit={check} className="mt-5 space-y-3">
          <Field label="Certificate number"><input className={inputCls} value={number} onChange={(e) => setNumber(e.target.value)} placeholder="e.g. PRRI-12-0034" required /></Field>
          <Field label="Last name"><input className={inputCls} value={lastName} onChange={(e) => setLastName(e.target.value)} required /></Field>
          <Button type="submit" icon="shield" disabled={busy}>{busy ? 'Checking…' : 'Check certificate'}</Button>
        </form>
        <div aria-live="polite">
          {error && <p className="mt-4 flex items-center gap-2 text-[13px] text-danger"><Icon name="alert" size={14} />{error}</p>}
          {result && !result.found && <p className="mt-4 rounded-xl bg-amber-50 p-3 text-[13px] text-amber-900">No certificate matches that number and last name.</p>}
          {result?.found && (
            <div className={`mt-4 rounded-xl p-4 text-[13px] ${result.valid ? 'bg-emerald-50 text-emerald-900' : 'bg-red-50 text-red-900'}`}>
              <strong className="flex items-center gap-2 font-medium"><Icon name={result.valid ? 'check' : 'alert'} size={15} />{result.valid ? 'Valid certificate' : 'This certificate was revoked'}</strong>
              <p className="mt-2">{result.name}</p>
              <p>{result.activity}</p>
              <p>{result.agency}</p>
              <p className="mt-1 text-xs opacity-80">{result.number}{result.releasedAt ? ` · released ${new Date(result.releasedAt).toLocaleDateString('en-PH', { dateStyle: 'long' })}` : ''}</p>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
