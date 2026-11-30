import { useRef, useState } from 'react';
import { Avatar, Badge, Button, Cell, DataTable, Field, Icon, Metric, Modal, Panel, SearchInput, Select, inputCls } from '../ui';
import DocumentPreviewModal from '../modals/DocumentPreviewModal';
import { useConfirm } from '../modals/confirmContext';
import { useEditing } from './editContext';
import { sessionOrder } from '../../lib/sessions';
import { useStore } from '../../hooks/useStore';
import { downloadCsv } from '../../lib/download';

/**
 * A picture standing in for the session's QR code (the pattern is drawn from the session's token, but it is not a
 * scannable code yet). The short code under it is real: participants can type it in the app instead.
 */
function QrPreview({ seed }) {
  const n = 21;
  const cells = [];
  let h = [...seed].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const finder = (x < 7 && y < 7) || (x >= n - 7 && y < 7) || (x < 7 && y >= n - 7);
    h = (h * 1103515245 + 12345) >>> 0;
    const edge = (a, b) => a === 0 || a === 6 || b === 0 || b === 6;
    const on = finder
      ? (() => { const fx = x % (n - 7 + 0) < 7 ? x : x - (n - 7); const fy = y < 7 ? y : y - (n - 7); return edge(fx, fy) || (fx >= 2 && fx <= 4 && fy >= 2 && fy <= 4); })()
      : (h >> 16) % 2 === 0;
    if (on) cells.push(<rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" />);
  }
  return <svg viewBox={`-1 -1 ${n + 2} ${n + 2}`} className="mx-auto h-48 w-48 rounded-2xl bg-white p-2 text-ink-950" fill="currentColor" shapeRendering="crispEdges" role="img" aria-label="Session QR code">{cells}</svg>;
}

const POINTS = [
  { key: 'amIn',  label: 'AM check-in',  period: 'AM' },
  { key: 'amOut', label: 'AM check-out', period: 'AM' },
  { key: 'pmIn',  label: 'PM check-in',  period: 'PM' },
  { key: 'pmOut', label: 'PM check-out', period: 'PM' },
];
const STATUSES = ['Checked in', 'Checked out', 'Not yet', 'Pending sync'];

/** One check point: the status, with the time it was recorded underneath. `onRecord` lets staff record it by hand. */
function Point({ cell, onRecord }) {
  return (
    <div>
      <Badge value={cell.status} />
      <small className="mt-0.5 block pl-3.5 text-[11px] tabular-nums text-ink-500">
        {cell.time || '—'}{cell.method === 'manual' && <span className="ml-1 text-ink-400">(by staff)</span>}
      </small>
      {onRecord && cell.status === 'Not yet' && (
        <button type="button" onClick={onRecord} className="ml-2.5 mt-0.5 text-[11px] font-medium text-brand-700 hover:text-brand-900">Record now</button>
      )}
    </div>
  );
}

/**
 * AttendanceTab — attendance lives inside the activity (it is per activity).
 * Each day has four check points: AM check-in, AM check-out, PM check-in and PM check-out.
 */
export default function AttendanceTab({ activity, notify }) {
  const { staffDays, sessions, attendanceSheets, attachSheets, deleteDocument, recordAttendance, ws } = useStore();
  const editing = useEditing();
  const confirm = useConfirm();
  const [attaching, setAttaching] = useState(false);
  const [viewing, setViewing] = useState(null);
  const sheets = [...attendanceSheets].sort((a, b) => a.day - b.day || a.id - b.id);
  const removeSheet = async (sh) => {
    if (await confirm({ tone: 'danger', title: 'Remove this attendance sheet?', message: `“${sh.file}” will no longer be attached to this activity.`, confirmLabel: 'Remove' })) {
      if (!(await deleteDocument(sh.id))) return false;
      notify?.('Attendance sheet removed');
      return true;
    }
    return false;
  };
  const coversText = (sh) => (sh.covers === 'Whole day' ? 'Whole day' : sh.covers === 'AM' || sh.covers === 'PM' ? `${sh.covers} check-ins` : sessions.find((x) => String(x.id) === sh.covers)?.title ?? 'Session');
  const [day, setDay] = useState(staffDays[0]?.n ?? 1);
  const [session, setSession] = useState('All sessions');
  const [status, setStatus] = useState('All statuses');
  const [query, setQuery] = useState('');
  const [qr, setQr] = useState(false);

  const live = activity.status === 'Ongoing' || activity.status === 'Upcoming';
  const shown = POINTS.filter((p) => session === 'All sessions' || session === `${p.period} only`);

  // Every registered participant, with the chosen day's four check points
  const NOT_YET = { status: 'Not yet', time: '' };
  const everyone = ws.attendance.map((p) => ({ ...p, ...Object.fromEntries(POINTS.map((pt) => [pt.key, p.days?.[day]?.[pt.key] ?? NOT_YET])) }));
  const rows = everyone.filter((p) => {
    if (!p.name.toLowerCase().includes(query.toLowerCase())) return false;
    if (status !== 'All statuses' && !shown.some((pt) => p[pt.key].status === status)) return false;
    return true;
  });

  const count = (key) => everyone.filter((p) => p[key].status === (key.endsWith('In') ? 'Checked in' : 'Checked out')).length;
  const registered = everyone.length;
  const pending = everyone.reduce((n, p) => n + POINTS.filter((pt) => p[pt.key].status === 'Pending sync').length, 0);
  const pct = (n) => (registered ? `${Math.round((n / registered) * 100)}% of registered` : 'No one registered');
  const daySessionsOf = (period) => sessions.filter((s) => s.day === day && s.period === period);
  const record = async (p, pt) => {
    if (await recordAttendance({ userId: p.userId, day, point: pt.key })) notify?.(`${pt.label} recorded for ${p.name}`);
  };

  // Paper sheets for the chosen day that cover the check points on screen (a session sheet counts for its period).
  const periodOf = (sh) => (sh.covers === 'AM' || sh.covers === 'PM' ? sh.covers : sessions.find((x) => String(x.id) === sh.covers)?.period);
  const daySheets = sheets.filter((sh) => sh.day === day && (sh.covers === 'Whole day' || shown.some((pt) => pt.period === periodOf(sh))));
  const chipText = (sh) => (sh.covers === 'Whole day' ? 'Whole day' : sh.covers === 'AM' || sh.covers === 'PM' ? `${sh.covers} sheet` : `${periodOf(sh) ?? ''} session`.trim());

  const columns = [
    { key: 'name', label: 'Participant', render: (p) => <div className="flex items-center gap-3"><Avatar name={p.name} size="sm" /><Cell title={p.name} sub={p.agency} /></div> },
    ...shown.map((pt) => ({
      key: pt.key, label: pt.label,
      render: (p) => <Point cell={p[pt.key]} onRecord={editing && daySessionsOf(pt.period).length ? () => record(p, pt) : undefined} />,
    })),
    {
      key: 'paper', label: 'Paper sheet',
      render: () => (daySheets.length ? (
        <div className="flex flex-wrap gap-1">
          {daySheets.map((sh) => (
            <button key={sh.id} type="button" onClick={() => setViewing(sh)} title={`${sh.file} · ${coversText(sh)}`}
              className="inline-flex h-7 items-center gap-1.5 rounded-full bg-brand-100/70 px-2.5 text-xs text-brand-800 transition-colors hover:bg-brand-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400">
              <Icon name={sh.mime?.startsWith('image/') ? 'image' : 'file'} size={12} />{chipText(sh)}
            </button>
          ))}
        </div>
      ) : <span className="text-xs text-ink-400">—</span>),
    },
  ];

  const exportCsv = () => {
    downloadCsv(`attendance-${activity.id}-day-${day}.csv`, [
      ['Participant', 'Organization', ...POINTS.flatMap((p) => [p.label, `${p.label} time`])],
      ...rows.map((p) => [p.name, p.agency, ...POINTS.flatMap((pt) => [p[pt.key].status, p[pt.key].time])]),
    ]);
    notify?.('Attendance exported as CSV');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-medium text-ink-950">Attendance monitoring</h2>
          <p className="text-xs text-ink-500">Participants scan in and out twice a day: morning and afternoon.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" icon="download" onClick={exportCsv}>Export attendance</Button>
          <Button size="sm" icon="scan" onClick={() => setQr(true)}>Show QR code</Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 xl:grid-cols-5">
        <Metric label="Registered" value={registered} note="Total participants" />
        {POINTS.map((pt) => <Metric key={pt.key} label={pt.label} value={count(pt.key)} note={pct(count(pt.key))} tone="brand" />)}
      </div>

      <Panel pad={false} className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-3 p-4">
          <SearchInput value={query} onChange={setQuery} placeholder="Search participant…" className="w-full sm:w-64" />
          <Select value={day} onChange={(e) => setDay(Number(e.target.value))} aria-label="Day">
            {staffDays.map((d) => <option key={d.n} value={d.n}>Day {d.n} · {d.label.split(',')[0]}</option>)}
          </Select>
          <Select value={session} onChange={(e) => setSession(e.target.value)} aria-label="Session">
            <option>All sessions</option><option>AM only</option><option>PM only</option>
          </Select>
          <Select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
            <option>All statuses</option>{STATUSES.map((s) => <option key={s}>{s}</option>)}
          </Select>
          <div className="ml-auto flex items-center gap-3">
            <span className="flex items-center gap-2 text-xs text-ink-500">
              <i className={`h-1.5 w-1.5 rounded-full ${live ? 'animate-pulse bg-emerald-400' : 'bg-ink-400'}`} />
              {live ? 'Live sync active' : 'Check-in is closed'}{pending > 0 && ` · ${pending} pending sync`}
            </span>
            {/* Paper attendance: a signed sheet (scan or photo) kept with the day's attendance */}
            <Button size="sm" icon="upload" disabled={!editing} title={editing ? 'Attach a scan or photo of the signed paper attendance' : 'Press Edit activity to attach a sheet'} onClick={() => setAttaching(true)}>Attach sheet</Button>
          </div>
        </div>
        <DataTable columns={columns} rows={rows} empty="No participants match these filters." />
      </Panel>

      {qr && <QrModal activity={activity} day={day} sessions={sessions.filter((s) => s.day === day).sort(sessionOrder)} onClose={() => setQr(false)} />}
      {attaching && (
        <AttachSheetModal
          days={staffDays} sessions={sessions} defaultDay={day} onClose={() => setAttaching(false)}
          onAttach={async (entry) => { if (await attachSheets(entry)) notify?.(entry.files.length === 1 ? `${entry.files[0].name} attached` : `${entry.files.length} sheets attached`); }}
        />
      )}
      {viewing && (
        <DocumentPreviewModal
          doc={{ ...viewing, type: 'Attendance sheet' }} onClose={() => setViewing(null)} notify={notify}
          details={[['Day', `Day ${viewing.day} · ${staffDays.find((d) => d.n === viewing.day)?.label.split(',')[0] ?? ''}`], ['Covers', coversText(viewing)], ['Note', viewing.note || '—']]}
          onRemove={editing ? async () => { if (await removeSheet(viewing)) setViewing(null); } : undefined}
        />
      )}
    </div>
  );
}

/** One code per session and direction, so a participant cannot check out with the check-in code. */
function QrModal({ activity, day, sessions, onClose }) {
  const [sessionId, setSessionId] = useState(sessions[0]?.id);
  const [direction, setDirection] = useState('in');
  const s = sessions.find((x) => x.id === Number(sessionId));
  return (
    <Modal title="Attendance QR code" subtitle={`${activity.title} · Day ${day}`} onClose={onClose} width={460}
      footer={<><span /><Button onClick={onClose}>Done</Button></>}>
      {!s ? (
        <p className="pb-4 text-center text-[13px] text-ink-500">Day {day} has no sessions yet. Add them in the Sessions tab.</p>
      ) : (
        <div className="space-y-4 pb-2 text-center">
          <Select value={sessionId} onChange={(e) => setSessionId(Number(e.target.value))} aria-label="Session" className="w-full">
            {sessions.map((x) => <option key={x.id} value={x.id}>{x.period} · {x.time} · {x.title}</option>)}
          </Select>
          <div role="tablist" aria-label="Check point" className="glass-inset inline-flex rounded-full p-0.5">
            {[['in', 'Check-in'], ['out', 'Check-out']].map(([id, label]) => (
              <button key={id} role="tab" aria-selected={direction === id} onClick={() => setDirection(id)}
                className={`rounded-full px-4 py-1.5 text-xs transition-colors ${direction === id ? 'bg-white font-medium text-ink-950 shadow-sm' : 'text-ink-500 hover:text-ink-950'}`}>{label}</button>
            ))}
          </div>
          <QrPreview seed={`${s.qr}-${direction}`} />
          <p className="text-[13px] text-ink-700">Session code <strong className="font-mono text-base tracking-[0.2em] text-ink-950">{s.code}</strong></p>
          <p className="text-xs text-ink-500">Participants record their {direction === 'in' ? 'check-in' : 'check-out'} for “{s.title}” with the UniFyle app. Check-in opens 30 minutes before the session and closes 30 minutes after it.</p>
        </div>
      )}
    </Modal>
  );
}

const ACCEPT = '.pdf,.jpg,.jpeg,.png';
const MAX_BYTES = 10 * 1048576;

/** Attach one or more scanned or photographed attendance sheets to a day (the whole day, AM, PM or one session). */
function AttachSheetModal({ days, sessions, defaultDay, onAttach, onClose }) {
  const input = useRef(null);
  const [files, setFiles] = useState([]);
  const [day, setDay] = useState(defaultDay);
  const [covers, setCovers] = useState('Whole day');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const daySessions = sessions.filter((s) => s.day === Number(day)).sort(sessionOrder);

  const pick = (list) => {
    const chosen = [...list];
    const bad = chosen.find((f) => !/\.(pdf|jpe?g|png)$/i.test(f.name));
    const big = chosen.find((f) => f.size > MAX_BYTES);
    if (bad) setError(`“${bad.name}” is not a PDF or an image (JPG, PNG).`);
    else if (big) setError(`“${big.name}” is larger than 10 MB.`);
    else setError('');
    setFiles(chosen.filter((f) => /\.(pdf|jpe?g|png)$/i.test(f.name) && f.size <= MAX_BYTES));
  };

  const attach = () => {
    onAttach({ day: Number(day), covers, note: note.trim(), files });
    onClose();
  };

  return (
    <Modal title="Attach attendance sheet" subtitle="A scan or photo of the signed paper attendance" onClose={onClose} width={520}
      footer={<><span /><div className="flex gap-2"><Button variant="secondary" onClick={onClose}>Cancel</Button><Button disabled={!files.length} onClick={attach}>{files.length > 1 ? `Attach ${files.length} files` : 'Attach'}</Button></div></>}>
      <div className="space-y-4 pb-2">
        <input ref={input} type="file" accept={ACCEPT} multiple className="sr-only" onChange={(e) => { pick(e.target.files ?? []); e.target.value = ''; }} />
        <button type="button" onClick={() => input.current?.click()}
          className="flex w-full items-center gap-3 rounded-2xl border-2 border-dashed border-ink-200 bg-white/50 p-4 text-left transition-colors hover:border-brand-400 hover:bg-brand-50/50">
          <span className="grid h-10 w-10 flex-shrink-0 place-items-center rounded-lg bg-ink-100 text-ink-600"><Icon name="upload" size={17} /></span>
          <span className="min-w-0">
            <strong className="block truncate text-[13px] font-medium text-ink-800">{files.length ? files.map((f) => f.name).join(', ') : 'Choose files'}</strong>
            <small className="text-xs text-ink-500">PDF, JPG or PNG, up to 10 MB each. You can choose several pages at once.</small>
          </span>
        </button>
        {error && <p className="flex items-center gap-1.5 text-xs text-danger"><Icon name="alert" size={13} />{error}</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Day">
            <select className={inputCls} value={day} onChange={(e) => { setDay(Number(e.target.value)); setCovers('Whole day'); }}>
              {days.map((d) => <option key={d.n} value={d.n}>Day {d.n} · {d.label.split(',')[0]}</option>)}
            </select>
          </Field>
          <Field label="Covers">
            <select className={inputCls} value={covers} onChange={(e) => setCovers(e.target.value)}>
              <option>Whole day</option>
              <option value="AM">AM check-ins</option>
              <option value="PM">PM check-ins</option>
              {daySessions.map((s) => <option key={s.id} value={String(s.id)}>{s.period} · {s.title} ({s.room})</option>)}
            </select>
          </Field>
        </div>
        <Field label="Note (optional)"><input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Signed by the registration desk" /></Field>
      </div>
    </Modal>
  );
}
