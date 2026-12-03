import { useConfirm } from '../modals/confirmContext';
import { useRef, useState } from 'react';
import { ActionIcon, Avatar, Badge, Button, Cell, DataTable, Icon, Panel, PanelTitle, ProgressBar, Select } from '../ui';
import { useStore } from '../../hooks/useStore';
import { useAccess, useEditing } from './editContext';
import { ACTIVITY_ROLE_HELP, PARTNER_ROLES, STAFF_ROLES, roleTone } from '../../lib/activityAccess';
import { useAuth } from '../../context/AuthContext';
import AddDayModal from '../modals/AddDayModal';
import DocumentPreviewModal, { downloadDoc } from '../modals/DocumentPreviewModal';
import ResourceModal from '../modals/ResourceModal';
import SessionMaterialsModal from '../modals/SessionMaterialsModal';
import SessionModal from '../modals/SessionModal';
import { copyText } from '../../lib/download';
import { completionTable, demographicTables, exportPdf } from '../../lib/reportTables';
import { estOf } from '../../lib/budgetModel';
import { sessionOrder } from '../../lib/sessions';
import { computeReadiness } from '../../lib/readiness';
import AddParticipantModal from '../modals/AddParticipantModal';
import AssignStaffModal from '../modals/AssignStaffModal';
import PartnerSelect from '../shared/PartnerSelect';

const Detail = ({ label, value }) => (
  <div>
    <dt className="text-xs text-ink-500">{label}</dt>
    <dd className="mt-0.5 text-[13px] text-ink-950">{value}</dd>
  </div>
);

/* ── Overview ─────────────────────────────────────────────────────── */
const lineInput = 'glass-input h-10 w-full rounded-xl px-3.5 text-[13px] text-ink-950 placeholder:text-ink-400';

function BulletList({ title, items }) {
  return (
    <div>
      <h3 className="text-xs font-medium text-ink-500">{title}</h3>
      {items.length ? (
        <ul className="mt-2 space-y-1.5">
          {items.map((t) => (
            <li key={t} className="flex gap-2.5 text-[13px] leading-snug text-ink-800"><i className="mt-[7px] h-1.5 w-1.5 flex-shrink-0 rounded-full bg-brand-500" />{t}</li>
          ))}
        </ul>
      ) : <p className="mt-2 text-[13px] text-ink-400">Not written yet. Add them in Plan &amp; Agencies.</p>}
    </div>
  );
}

export function OverviewTab({ activity, goTab, notify }) {
  const editing = useEditing();
  const { sessions, items, profile, logo, people, staffDays, resources, documents, feedbackForms, getDetails, setDetails, updateActivity, fundingNames, partnersOf, ws } = useStore();
  const { user, role } = useAuth();
  const d = getDetails(activity);
  const partnerCount = partnersOf(activity.id).length;
  const partnerText = partnerCount ? `${partnerCount} partner organization${partnerCount === 1 ? '' : 's'}` : '';
  const { checks, percent } = computeReadiness({ activity, details: d, sessions, staffDays, resources, documents, items, feedbackForms, partnerRoles: partnersOf(activity.id) });
  const upNext = sessions.find((s) => s.status === 'Ongoing') ?? sessions.find((s) => s.status === 'Upcoming');
  const ordered = [...sessions].sort(sessionOrder);
  const set = (patch) => setDetails(activity.id, patch);
  const dash = (v) => v || <span className="text-ink-400">Not set</span>;

  const report = async () => {
    const mine = items.filter((i) => i.activityId === activity.id);
    const allocated = mine.reduce((t, i) => t + estOf(i), 0);
    const expenses = mine.reduce((t, i) => t + (i.actual ?? 0), 0);
    const completion = completionTable(ws.certificates.rows, people);
    const registered = new Set(ws.certificates.rows.map((r) => r.userId));
    try {
      await exportPdf({
        name: `Activity report ${activity.title}`, profile, logo, user, role, landscape: true,
        title: `Activity report: ${activity.title}`,
        details: [`${activity.type} · ${activity.date} · ${activity.venue}`, `Status: ${activity.status} · Readiness: ${percent}%`],
        sections: [
          { heading: 'At a glance', head: ['Measure', 'Value'], rows: [['Participants', `${activity.participants} of ${activity.capacity}`], ['Sessions', sessions.length], ['Allocated budget', `PHP ${allocated.toLocaleString('en-PH')}`], ['Expenses', `PHP ${expenses.toLocaleString('en-PH')}`], ['Remaining', `PHP ${(allocated - expenses).toLocaleString('en-PH')}`]] },
          demographicTables(people.filter((p) => registered.has(p.userId)))[0],
          { ...completion, empty: 'No registered participants yet.' },
        ],
      });
      notify?.('Activity report downloaded');
    } catch {
      notify?.('The report could not be created. Try again.');
    }
  };
  const actions = [
    { icon: 'scan', label: 'Open attendance', run: () => goTab('attendance') },
    { icon: 'link', label: 'Copy activity code', run: async () => notify?.((await copyText(ws.joinCode)) ? `Activity code ${ws.joinCode} copied. Participants type it in the app to register.` : `Activity code: ${ws.joinCode}`) },
    { icon: 'file', label: 'Generate report', run: report },
  ];

  return (
    <div className="space-y-4">
      {/* Row 1: both cards share one height */}
      <div className="grid grid-cols-1 items-stretch gap-4 xl:grid-cols-[1.7fr_1fr]">
        <Panel>
          <PanelTitle title="Activity overview" subtitle={editing ? 'Editing. Changes show immediately; Cancel puts them back.' : undefined} />

          {editing ? (
            <div className="space-y-4">
              <label className="block space-y-1.5"><span className="text-xs text-ink-600">Description</span>
                <textarea rows={3} value={d.description} onChange={(e) => set({ description: e.target.value })} className="glass-input w-full rounded-xl px-3.5 py-2.5 text-[13px] leading-relaxed text-ink-950" /></label>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block space-y-1.5"><span className="text-xs text-ink-600">Funding source</span>
                  <select className={lineInput} value={d.funding} onChange={(e) => set({ funding: e.target.value })}>
                    {(fundingNames.includes(d.funding) || !d.funding ? fundingNames : [d.funding, ...fundingNames]).map((n) => <option key={n}>{n}</option>)}
                  </select></label>
                <label className="block space-y-1.5"><span className="text-xs text-ink-600">Activity lead</span><input className={lineInput} value={d.lead} onChange={(e) => set({ lead: e.target.value })} /></label>
                <div className="space-y-1.5"><span className="text-xs text-ink-600">Participating agencies</span><p className="flex h-10 items-center text-[13px] text-ink-700">{partnerText || 'None yet'}<small className="ml-2 text-xs text-ink-400">Manage them in Plan &amp; Agencies</small></p></div>
                <div className="grid grid-cols-[96px_1fr] gap-3">
                  <label className="block space-y-1.5"><span className="text-xs text-ink-600">Target</span><input type="number" min="1" className={lineInput} value={activity.capacity} onChange={(e) => updateActivity(activity.id, { capacity: Math.max(1, Number(e.target.value) || 1) })} /></label>
                  <label className="block space-y-1.5"><span className="text-xs text-ink-600">Who</span><input className={lineInput} value={d.audience} onChange={(e) => set({ audience: e.target.value })} placeholder="e.g. rubber farmers" /></label>
                </div>
                <label className="block space-y-1.5"><span className="text-xs text-ink-600">Topics</span><input className={lineInput} value={d.topics} onChange={(e) => set({ topics: e.target.value })} /></label>
                <label className="block space-y-1.5"><span className="text-xs text-ink-600">Documentation</span><input className={lineInput} value={d.documentation} onChange={(e) => set({ documentation: e.target.value })} placeholder="e.g. Photo, attendance and report" /></label>
              </div>
            </div>
          ) : (
            <>
              <p className="text-[13px] leading-relaxed text-ink-600">{d.description || <span className="text-ink-400">No description yet. Press Edit activity to write one.</span>}</p>
              <dl className="mt-5 grid gap-x-8 gap-y-4 sm:grid-cols-2">
                <Detail label="Funding source" value={dash(d.funding)} />
                <Detail label="Activity lead" value={dash(d.lead)} />
                <Detail label="Participating agencies" value={dash(partnerText)} />
                <Detail label="Target participants" value={`${activity.capacity} ${d.audience}`} />
                <Detail label="Topics" value={dash(d.topics)} />
                <Detail label="Documentation" value={dash(d.documentation)} />
              </dl>
            </>
          )}

          <div className="mt-6 grid gap-6 border-t border-[var(--glass-divider)] pt-5 sm:grid-cols-2">
            <BulletList title="Objectives" items={d.objectives} />
            <BulletList title="Expected outcomes" items={d.outcomes} />
          </div>
        </Panel>

        <Panel className="flex flex-col">
          <PanelTitle title="Activity readiness" subtitle="Across every tab of this activity" />
          <div className="flex items-end justify-between">
            <strong className="block text-[28px] font-medium leading-none tracking-[-0.5px] text-ink-950">{percent}%</strong>
            <span className="text-xs text-ink-500">{checks.filter((c) => c.ok).length} of {checks.length} ready</span>
          </div>
          <ProgressBar value={percent} tone={percent >= 80 ? 'ok' : 'brand'} className="my-3" />
          <ul className="space-y-0.5">
            {checks.map((c) => (
              <li key={c.id}>
                <button onClick={() => goTab(c.tab)} className="flex w-full items-center gap-2.5 rounded-lg px-1.5 py-1.5 text-left text-xs transition-colors hover:bg-white/60">
                  <Icon name={c.ok ? 'check' : 'clock'} size={14} className={c.ok ? 'text-emerald-500' : 'text-ink-500'} />
                  <span className="flex-1 text-ink-700">{c.label}</span>
                  <span className={c.ok ? 'text-ink-950' : 'font-medium text-amber-700'}>{c.value}</span>
                </button>
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      {/* Row 2: the schedule beside two stacked cards that end at the same line */}
      <div className="grid grid-cols-1 items-stretch gap-4 xl:grid-cols-[1.7fr_1fr]">
        <Panel>
          <PanelTitle title="Program schedule" subtitle={`${staffDays.length} days, ${sessions.length} learning sessions`}>
            <Button variant="ghost" size="sm" onClick={() => goTab('sessions')}>Manage sessions</Button>
          </PanelTitle>
          <div className="space-y-5">
            {staffDays.map((day) => (
              <div key={day.n}>
                <p className="mb-2 text-xs"><span className="font-medium text-brand-700">DAY {day.n}</span> <span className="text-ink-500">· {day.label}</span></p>
                <ul className="space-y-1">
                  {ordered.filter((s) => s.day === day.n).map((s) => (
                    <li key={s.id} className="flex items-center gap-4 rounded-xl px-3 py-2.5 hover:bg-white/50">
                      <i className={`h-2 w-2 flex-shrink-0 rounded-full ${s.status === 'Completed' ? 'bg-emerald-400' : s.status === 'Ongoing' ? 'bg-brand-500' : 'bg-ink-400/60'}`} />
                      <span className="w-[92px] flex-shrink-0 text-xs tabular-nums text-ink-500">{s.time.split('–')[0]}</span>
                      <Cell title={s.title} sub={`${s.speaker}, ${s.room}`} />
                      <span className="ml-auto"><Badge value={s.status} /></span>
                    </li>
                  ))}
                  {!ordered.some((s) => s.day === day.n) && <li className="px-3 py-2 text-xs text-ink-500">No sessions on this day yet.</li>}
                </ul>
              </div>
            ))}
          </div>
        </Panel>

        <div className="flex flex-col gap-4">
          <Panel>
            <PanelTitle title="Quick actions" />
            <ul className="space-y-1">
              {actions.map((q) => (
                <li key={q.label}>
                  <button onClick={q.run} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[13px] text-ink-800 transition-colors hover:bg-white/60">
                    <Icon name={q.icon} size={15} className="text-ink-600" />
                    <span className="flex-1">{q.label}</span>
                    <Icon name="arrow" size={14} className="text-ink-400" />
                  </button>
                </li>
              ))}
            </ul>
          </Panel>

          <Panel className="flex flex-1 flex-col">
            <PanelTitle title={upNext?.status === 'Ongoing' ? 'Happening now' : 'Up next'} />
            {upNext ? (
              <>
                <strong className="text-[15px] font-medium leading-snug text-ink-950">{upNext.title}</strong>
                <dl className="mt-3 space-y-2 text-xs">
                  {[['When', `Day ${upNext.day}, ${upNext.date} · ${upNext.time}`], ['Resource person', upNext.speaker], ['Venue', upNext.room]].map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-4"><dt className="text-ink-500">{k}</dt><dd className="text-right text-ink-950">{v}</dd></div>
                  ))}
                </dl>
                <Button variant="secondary" size="sm" icon="scan" className="mt-auto self-start" onClick={() => goTab('attendance')}>Open attendance</Button>
              </>
            ) : <p className="text-[13px] text-ink-500">Every session is complete.</p>}
          </Panel>
        </div>
      </div>
    </div>
  );
}

/* ── Plan & Agencies ──────────────────────────────────────────────── */
function EditableList({ title, subtitle, items, onChange, placeholder }) {
  const editing = useEditing();
  const set = (i, v) => onChange(items.map((x, j) => (j === i ? v : x)));
  return (
    <Panel>
      <PanelTitle title={title} subtitle={subtitle} />
      <ul className="space-y-2">
        {items.map((r, i) => (
          <li key={i} className="flex items-center gap-2">
            <input value={r} onChange={(e) => set(i, e.target.value)} placeholder={placeholder} aria-label={`${title} ${i + 1}`} disabled={!editing}
              className="glass-input h-10 min-w-0 flex-1 rounded-xl px-3.5 text-[13px] text-ink-950 placeholder:text-ink-400 disabled:cursor-not-allowed disabled:bg-white/30 disabled:text-ink-600" />
            <ActionIcon icon="close" tone="danger" label="Remove" disabled={!editing} onClick={() => onChange(items.filter((_, j) => j !== i))} />
          </li>
        ))}
        {!items.length && <li className="text-[13px] text-ink-500">Nothing written yet.{editing ? '' : ' Press Edit activity to add some.'}</li>}
      </ul>
      <Button variant="ghost" size="sm" icon="plus" className="mt-3" disabled={!editing} onClick={() => onChange([...items, ''])}>Add</Button>
    </Panel>
  );
}

export function PlanTab({ activity, notify }) {
  const editing = useEditing();
  const confirm = useConfirm();
  const { getDetails, setDetails, partners, partnersOf, setPartnersOf, uploadDocument, deleteDocument, documents } = useStore();
  const d = getDetails(activity);
  const set = (patch) => setDetails(activity.id, patch);
  const [flow, setFlow] = useState(false);
  // The program flow file is kept with the activity's documents; details.programFlow points to it
  const flowDoc = d.programFlow ? { ...d.programFlow, ...(documents.find((x) => x.id === d.programFlow.docId) ?? {}) } : null;
  const roles = partnersOf(activity.id);
  const partner = (id) => partners.find((p) => p.id === id);
  const removePartner = async (r) => {
    if (await confirm({ tone: 'danger', title: `Remove ${partner(r.partnerId)?.name ?? 'this partner'}?`, message: 'It will no longer be listed for this activity. It stays in your partner directory.', confirmLabel: 'Remove' })) setPartnersOf(activity.id, (l) => l.filter((x) => x.id !== r.id));
  };
  const fileRef = useRef(null);

  const attach = async (f) => {
    if (!f) return;
    const res = await uploadDocument('Program flow', f);
    const doc = res?.documents.find((x) => x.type === 'Program flow' && x.file === f.name);
    if (!doc) return;
    if (d.programFlow?.docId) await deleteDocument(d.programFlow.docId);
    set({ programFlow: { file: doc.file, type: 'Program flow', size: doc.size, uploaded: doc.uploaded, docId: doc.id } });
    notify?.(`${f.name} attached as the program flow`);
  };
  const detach = async () => {
    if (await confirm({ tone: 'danger', title: 'Remove the program flow?', message: `“${d.programFlow.file}” will no longer be attached to this activity.`, confirmLabel: 'Remove file' })) {
      if (d.programFlow.docId) await deleteDocument(d.programFlow.docId);
      set({ programFlow: null });
    }
  };

  const columns = [
    { key: 'agency', label: 'Agency', render: (r) => <span><strong className="block font-medium text-ink-950">{partner(r.partnerId)?.name ?? 'Unknown partner'}</strong><small className="text-xs text-ink-500">{partner(r.partnerId)?.type}</small></span> },
    {
      key: 'role', label: 'Role in this activity',
      render: (r) => (
        <Select value={r.role} aria-label={`Role of ${partner(r.partnerId)?.name}`} disabled={!editing} className="disabled:cursor-not-allowed disabled:opacity-60"
          onChange={(e) => { setPartnersOf(activity.id, (l) => l.map((x) => (x.id === r.id ? { ...x, role: e.target.value } : x))); notify?.(`${partner(r.partnerId)?.name} is now ${e.target.value}`); }}>
          {PARTNER_ROLES.map((o) => <option key={o}>{o}</option>)}
        </Select>
      ),
    },
    { key: 'notes', label: 'Notes', render: (r) => <span className="text-ink-600">{r.notes}</span> },
    { key: 'rm', label: '', className: 'text-right', render: (r) => editing && <ActionIcon icon="trash" tone="danger" label={`Remove ${partner(r.partnerId)?.name}`} onClick={() => removePartner(r)} /> },
  ];
  const field = 'glass-input h-10 w-full rounded-xl px-3.5 text-[13px] text-ink-950 placeholder:text-ink-400';

  return (
    <div className="space-y-4">
      {flow && flowDoc && <DocumentPreviewModal doc={flowDoc} onClose={() => setFlow(false)} notify={notify} />}
      <Panel>
        <PanelTitle title="Training plan" subtitle="Prepared before the activity" />
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="space-y-4">
            <label className="block space-y-1.5"><span className="text-xs text-ink-500">Topics</span>
              {editing ? <input className={field} value={d.topics} onChange={(e) => set({ topics: e.target.value })} /> : <p className="text-[13px] text-ink-950">{d.topics || <span className="text-ink-400">Not set</span>}</p>}</label>
            <label className="block space-y-1.5"><span className="text-xs text-ink-500">Documentation</span>
              {editing ? <input className={field} value={d.documentation} onChange={(e) => set({ documentation: e.target.value })} placeholder="e.g. Photo, attendance and report" /> : <p className="text-[13px] text-ink-950">{d.documentation || <span className="text-ink-400">Not set</span>}</p>}</label>
          </div>

          <div>
            <span className="text-xs text-ink-500">Program flow</span>
            <input ref={fileRef} type="file" accept=".pdf,.doc,.docx,.jpg,.jpeg,.png" className="sr-only" id="flow-file" onChange={(e) => { attach(e.target.files?.[0]); e.target.value = ''; }} />
            {d.programFlow ? (
              <div className="glass-inset mt-1.5 flex items-center gap-3 rounded-2xl p-3">
                <span className="grid h-10 w-10 flex-shrink-0 place-items-center rounded-lg bg-white text-brand-600"><Icon name="file" size={17} /></span>
                <span className="min-w-0 flex-1"><strong className="block truncate text-[13px] font-medium text-ink-950">{d.programFlow.file}</strong><small className="text-xs text-ink-500">{d.programFlow.size}</small></span>
                <ActionIcon icon="eye" label="View program flow" onClick={() => setFlow(true)} />
                <ActionIcon icon="download" label="Download" tone="brand" onClick={() => { downloadDoc(flowDoc); notify?.(`Downloading ${d.programFlow.file}`); }} />
                <ActionIcon icon="upload" label="Replace file" disabled={!editing} onClick={() => fileRef.current?.click()} />
                <ActionIcon icon="trash" tone="danger" label="Remove file" disabled={!editing} onClick={detach} />
              </div>
            ) : (
              <button type="button" disabled={!editing} onClick={() => fileRef.current?.click()}
                className="mt-1.5 flex w-full items-center gap-3 rounded-2xl border-2 border-dashed border-ink-200 bg-white/50 p-3 text-left transition-colors enabled:hover:border-brand-400 enabled:hover:bg-brand-50/50 disabled:cursor-not-allowed disabled:opacity-60">
                <span className="grid h-10 w-10 flex-shrink-0 place-items-center rounded-lg bg-ink-100 text-ink-600"><Icon name="upload" size={17} /></span>
                <span><strong className="block text-[13px] font-medium text-ink-800">{editing ? 'Attach the program flow' : 'No program flow attached'}</strong><small className="text-xs text-ink-500">{editing ? 'PDF, Word or an image' : 'Press Edit activity to attach one.'}</small></span>
              </button>
            )}
          </div>
        </div>
      </Panel>
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
        <EditableList title="Objectives" subtitle="What participants should be able to do. Shown in the mobile Overview." items={d.objectives} onChange={(objectives) => set({ objectives })} placeholder="Perform correct tapping on a mature tree" />
        <EditableList title="Expected outcomes" subtitle="Results the agency expects after the activity. Shown in the mobile Overview." items={d.outcomes} onChange={(outcomes) => set({ outcomes })} placeholder="Participants adopt improved tapping" />
      </div>
      <Panel pad={false} className="overflow-hidden">
        <div className="p-5 pb-3"><PanelTitle title="Agency roles" subtitle="An agency can hold a different role in each activity, and one activity can involve several agencies" /></div>
        <DataTable columns={columns} rows={roles} empty="No partner agencies yet." />
        {editing && (
          <div className="border-t border-[var(--glass-divider)] p-4">
            <span className="mb-1.5 block text-xs text-ink-600">Add a partner agency</span>
            <PartnerSelect value={null} placeholder="Choose from your partners, or add a new one…" exclude={roles.map((r) => r.partnerId)} className="max-w-md"
              onChange={(id) => { if (id != null) { setPartnersOf(activity.id, (l) => [...l, { id: Date.now(), partnerId: id, role: 'Collaborating', notes: '' }]); notify?.(`${partner(id)?.name ?? 'Partner'} added`); } }} />
          </div>
        )}
      </Panel>
    </div>
  );
}

/* ── Sessions ─────────────────────────────────────────────────────── */
export function SessionsTab({ notify }) {
  const editing = useEditing();
  const access = useAccess();
  const canMaterials = access.editing && access.level !== 'view';   // materials stay editable for roles that may only upload them
  const confirm = useConfirm();
  const { sessions, staffDays, saveSession, deleteSession, addMaterial, removeMaterial } = useStore();
  const [form, setForm] = useState(null);         // { preset } to add, { initial } to edit
  const [managing, setManaging] = useState(null);

  const save = async (next) => {
    if (await saveSession(next)) notify?.(next.id ? 'Session updated' : 'Session added');
  };
  const remove = async (s) => {
    if (await confirm({ tone: 'danger', title: 'Delete this session?', message: `“${s.title}” and its materials will be removed from the program.`, confirmLabel: 'Delete session' })) {
      if (await deleteSession(s.id)) notify?.('Session deleted');
    }
  };

  const columns = [
    { key: 'time', label: 'Time', render: (s) => <span className="whitespace-nowrap tabular-nums text-ink-600">{s.time}</span> },
    { key: 'title', label: 'Session', render: (s) => <strong className="font-medium text-ink-950">{s.title}</strong> },
    { key: 'speaker', label: 'Resource person' },
    { key: 'room', label: 'Venue', render: (s) => <span className="inline-flex items-center gap-1.5"><Icon name="location" size={13} className="text-ink-400" />{s.room}</span> },
    { key: 'files', label: 'Materials', render: (s) => <span className="text-ink-600">{s.files} {s.files === 1 ? 'file' : 'files'}</span> },
    {
      key: 'm', label: 'Actions', className: 'text-right',
      render: (s) => (
        <div className="flex justify-start gap-0.5">
          <ActionIcon icon="file" tone="brand" label="Session materials" onClick={() => setManaging(s)} />
          <ActionIcon icon="edit" label="Edit session" disabled={!editing} onClick={() => setForm({ initial: s })} />
          <ActionIcon icon="trash" tone="danger" label="Delete session" disabled={!editing} onClick={() => remove(s)} />
        </div>
      ),
    },
  ];

  // Days come from the activity's days; a session on a day that was removed still shows under its day number.
  const dayNumbers = [...new Set([...staffDays.map((d) => d.n), ...sessions.map((x) => x.day)])].sort((x, y) => x - y);
  const dayLabel = (n) => staffDays.find((d) => d.n === n)?.label ?? `Day ${n}`;
  const ordered = [...sessions].sort(sessionOrder);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-medium text-ink-950">Sessions</h2>
          <p className="text-xs text-ink-500">A morning or afternoon can have several sessions, each with its own venue, QR attendance, materials and feedback.</p>
        </div>
        <Button size="sm" icon="plus" disabled={!editing || !staffDays.length} onClick={() => setForm({ preset: {} })}>Add session</Button>
      </div>
      {!staffDays.length && <Panel className="text-center text-[13px] text-ink-500">This activity has no dates yet. Set its start and end dates to plan sessions.</Panel>}

      {dayNumbers.map((n) => {
        const mine = ordered.filter((x) => x.day === n);
        return (
          <Panel key={n} pad={false} className="overflow-hidden">
            <div className="flex items-center gap-3 p-5 pb-2">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-100 text-[13px] font-medium text-brand-700">{n}</span>
              <div>
                <h3 className="text-sm font-medium text-ink-950">Day {n}</h3>
                <p className="text-xs text-ink-500">{dayLabel(n)} · {mine.length} {mine.length === 1 ? 'session' : 'sessions'}</p>
              </div>
            </div>
            {['AM', 'PM'].map((period) => {
              const rows = mine.filter((x) => x.period === period);
              const venues = new Set(rows.map((x) => x.room.trim().toLowerCase())).size;
              return (
                <div key={period} className="border-t border-[var(--glass-divider)]">
                  <div className="flex flex-wrap items-center justify-between gap-2 px-5 pb-1 pt-3">
                    <span className="flex items-center gap-2">
                      <Badge value={period} tone="info" variant="pill" />
                      <span className="text-xs text-ink-500">
                        {period === 'AM' ? 'Morning' : 'Afternoon'} · {rows.length} {rows.length === 1 ? 'session' : 'sessions'}{venues > 1 ? ` in ${venues} venues` : ''}
                      </span>
                    </span>
                    <Button variant="ghost" size="sm" icon="plus" disabled={!editing} onClick={() => setForm({ preset: { day: n, period } })}>Add to {period}</Button>
                  </div>
                  <DataTable columns={columns} rows={rows} empty={`No ${period} sessions on Day ${n}.`} />
                </div>
              );
            })}
          </Panel>
        );
      })}

      {form && (
        <SessionModal days={staffDays} sessions={sessions} initial={form.initial} preset={form.preset} onSave={save} onClose={() => setForm(null)} />
      )}
      {managing && (
        <SessionMaterialsModal session={sessions.find((x) => x.id === managing.id) ?? managing} editing={canMaterials} onClose={() => setManaging(null)} notify={notify}
          onAdd={(file) => addMaterial(managing.id, file)} onRemove={(m) => removeMaterial(m.id)} />
      )}
    </div>
  );
}

/* ── Staffing (one container per day) ─────────────────────────────── */
export function StaffingTab({ notify }) {
  const editing = useEditing();
  const confirm = useConfirm();
  const { user } = useAuth();
  const { staffDays: days, staffOptions, assignStaff, updateStaff, removeStaff, addDay: addActivityDay, removeDay: removeActivityDay, ws } = useStore();
  const [assigning, setAssigning] = useState(null);
  const [addingDay, setAddingDay] = useState(false);

  const assign = async (n, person) => {
    if (await assignStaff(n, { userId: person.userId, role: person.role, duty: person.duty })) notify?.(`${person.name} assigned to Day ${n}`);
  };
  const setRole = (id, role) => updateStaff(id, { role });
  const setStatus = async (s, status) => { if (await updateStaff(s.id, { status })) notify?.(`${s.name}: ${status}`); };
  const unassign = (id) => removeStaff(id);
  // A removed day takes its staff assignments and feedback form with it; later days are renumbered
  const removeDay = async (d) => { if (await removeActivityDay(d.date)) notify?.(`Day ${d.n} removed`); };
  const addDay = async (date) => { if (await addActivityDay(date)) notify?.('Day added'); };
  const lastDay = ws.days[ws.days.length - 1]?.date;

  const columns = (n) => [
    {
      key: 'name', label: 'Name',
      render: (s) => {
        const initials = s.name.replace(/^(Ms|Mr|Dr|Engr)\.\s*/, '').split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();
        return (
          <div className="flex items-center gap-3">
            <span aria-hidden="true" className={`inline-grid h-8 w-8 flex-shrink-0 place-items-center rounded-full text-[11px] font-medium ring-2 ring-white ${roleTone(s.role).avatar}`}>{initials}</span>
            <strong className="font-medium text-ink-950">{s.name}</strong>
          </div>
        );
      },
    },
    {
      key: 'role', label: 'Role in this activity',
      render: (s) => (editing
        ? <select value={s.role} onChange={(e) => setRole(s.id, e.target.value)} aria-label={`Role of ${s.name}`} className={`h-8 cursor-pointer rounded-full border-0 px-3 text-xs font-medium ring-1 focus:outline-none focus-visible:ring-2 ${roleTone(s.role).pill}`}>{STAFF_ROLES.map((r) => <option key={r}>{r}</option>)}</select>
        : <span className={`inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-xs font-medium ring-1 ${roleTone(s.role).pill}`}><i className={`h-1.5 w-1.5 rounded-full ${roleTone(s.role).dot}`} />{s.role}</span>),
    },
    { key: 'duty', label: 'Responsibility', render: (s) => <span className="text-ink-600">{s.duty}</span> },
    {
      key: 'status', label: 'Status',
      render: (s) => (editing
        ? <select value={s.status} onChange={(e) => setStatus(s, e.target.value)} aria-label={`Status of ${s.name}`} className="glass-input h-8 rounded-full px-3 text-xs text-ink-800">{['Assigned', 'Pending', 'Declined'].map((x) => <option key={x}>{x}</option>)}</select>
        : <Badge value={s.status} />),
    },
    {
      key: 'a', label: 'Actions', className: 'text-right',
      render: (s) => (
        <div className="flex justify-start gap-0.5">
          {/* the person assigned answers their own assignment */}
          {s.email === user?.email && s.status === 'Pending' && !editing && (
            <>
              <ActionIcon icon="check" tone="ok" label="Accept this assignment" onClick={() => setStatus(s, 'Assigned')} />
              <ActionIcon icon="close" tone="danger" label="Decline this assignment" onClick={() => setStatus(s, 'Declined')} />
            </>
          )}
          <ActionIcon icon="trash" tone="danger" label="Remove from this day" disabled={!editing} onClick={async () => { if (await confirm({ tone: 'danger', title: `Remove ${s.name} from Day ${n}?`, message: 'They will no longer be assigned to this day.', confirmLabel: 'Remove' })) unassign(s.id); }} />
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <p className="text-xs text-ink-500">Staff are assigned per day. The role you give someone decides what they can edit in this activity. Everyone keeps seeing every module; modules they cannot edit are read-only. The same person can be assigned on several days.</p>
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {ACTIVITY_ROLE_HELP.map(([r, text]) => (
          <div key={r} className={`rounded-2xl px-4 py-3 ring-1 ${roleTone(r).card}`}>
            <strong className={`flex items-center gap-2 text-[13px] font-medium ${roleTone(r).title}`}><i className={`h-2 w-2 rounded-full ${roleTone(r).dot}`} />{r}</strong>
            <small className="text-xs leading-snug text-ink-500">{text}</small>
          </div>
        ))}
      </div>

      {days.map((d) => (
        <Panel key={d.n} pad={false} className="overflow-hidden">
          <div className="flex items-center justify-between gap-3 p-5 pb-3">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-100 text-[13px] font-medium text-brand-700">{d.n}</span>
              <div>
                <h2 className="text-sm font-medium text-ink-950">Day {d.n}</h2>
                <p className="text-xs text-ink-500">{d.label} · {d.staff.length} {d.staff.length === 1 ? 'person' : 'people'} assigned</p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <Button size="sm" icon="plus" disabled={!editing} onClick={() => setAssigning(d)}>Assign staff</Button>
              {days.length > 1 && <ActionIcon icon="trash" tone="danger" label="Remove this day" disabled={!editing} onClick={async () => { if (await confirm({ tone: 'danger', title: `Remove Day ${d.n}?`, message: `${d.staff.length ? `All ${d.staff.length} staff assignments on this day` : 'This day'} will be removed, and later days are renumbered.`, confirmLabel: 'Remove day' })) removeDay(d); }} />}
            </div>
          </div>
          {d.staff.length
            ? <DataTable columns={columns(d.n)} rows={d.staff} />
            : <p className="border-t border-[var(--glass-divider)] px-5 py-8 text-center text-[13px] text-ink-500">No one is assigned to this day yet.</p>}
        </Panel>
      ))}

      <button
        type="button"
        disabled={!editing}
        onClick={() => setAddingDay(true)}
        className="flex w-full items-center justify-center gap-2 rounded-[18px] border-2 border-dashed border-ink-300 bg-white/30 py-6 text-[13px] font-medium text-ink-600 transition-colors enabled:hover:border-brand-400 enabled:hover:bg-brand-50/50 enabled:hover:text-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <span className="grid h-7 w-7 place-items-center rounded-full bg-white shadow-sm"><Icon name="plus" size={15} /></span>
        Add another day
      </button>

      {assigning && <AssignStaffModal day={assigning} people={staffOptions.filter((o) => !assigning.staff.some((s) => s.userId === o.userId))} onAssign={assign} onClose={() => setAssigning(null)} />}
      {addingDay && <AddDayModal nextNumber={days.length + 1} after={lastDay} taken={ws.days.map((d) => d.date)} onAdd={addDay} onClose={() => setAddingDay(false)} />}
    </div>
  );
}

/* ── Participants (registered only) ───────────────────────────────── */
export function ParticipantsTab({ activity }) {
  const editing = useEditing();
  const { people } = useStore();
  const [adding, setAdding] = useState(false);
  const rows = people.filter((p) => p.activityIds?.includes(activity.id));

  const columns = [
    { key: 'name', label: 'Participant', render: (p) => (
      <div className="flex items-center gap-3">
        <Avatar name={p.name || p.email} size="sm" />
        {p.name ? <Cell title={p.name} sub={p.email} /> : <Cell title={<span className="font-normal italic text-ink-500">Awaiting profile</span>} sub={p.email} />}
      </div>
    ) },
    { key: 'agency', label: 'Organization', render: (p) => <span className="text-ink-600">{p.agency || '—'}</span> },
    { key: 'category', label: 'Category', render: (p) => <span className="text-xs text-ink-600">{p.category}</span> },
    { key: 'registered', label: 'Registered on', render: (p) => <span className="whitespace-nowrap text-ink-600">{p.registered ?? '—'}</span> },
    { key: 'source', label: 'Source', render: (p) => <span className="text-xs text-ink-600">{p.source}</span> },
    { key: 'status', label: 'Status', render: (p) => <Badge value={p.status === 'Invited' ? 'Invited' : 'Registered'} tone={p.status === 'Invited' ? 'info' : 'ok'} /> },
  ];
  return (
    <Panel pad={false} className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 p-5 pb-3">
        <div>
          <h2 className="text-sm font-medium text-ink-950">Registered participants</h2>
          <p className="text-xs text-ink-500">{rows.length} of {activity.capacity} slots · people who registered for this activity</p>
        </div>
        <Button variant="secondary" size="sm" icon="plus" disabled={!editing} onClick={() => setAdding(true)}>Add participant</Button>
      </div>
      <DataTable columns={columns} rows={rows} empty="No one has registered yet." />
      {adding && <AddParticipantModal activity={activity} onClose={() => setAdding(false)} />}
    </Panel>
  );
}

/* ── Resources ────────────────────────────────────────────────────── */
export function ResourcesTab({ notify }) {
  const editing = useEditing();
  const confirm = useConfirm();
  const { resources, addResource, removeResource } = useStore();
  const [adding, setAdding] = useState(false);

  const remove = async (r) => {
    if (await confirm({ tone: 'danger', title: 'Remove this resource?', message: `“${r.resource}” will no longer be listed for this activity.`, confirmLabel: 'Remove resource' })) {
      if (await removeResource(r.id)) notify?.('Resource removed');
    }
  };

  const columns = [
    { key: 'type', label: 'Type', render: (r) => <Badge value={r.type} tone="muted" variant="pill" /> },
    { key: 'resource', label: 'Resource', render: (r) => <strong className="font-medium text-ink-950">{r.resource}</strong> },
    { key: 'allocated', label: 'Allocated' },
    { key: 'status', label: 'Status', render: (r) => <Badge value={r.status} /> },
    { key: 'a', label: 'Actions', className: 'text-right', render: (r) => <div className="flex justify-start"><ActionIcon icon="trash" tone="danger" label="Remove resource" disabled={!editing} onClick={() => remove(r)} /></div> },
  ];
  return (
    <Panel pad={false} className="overflow-hidden">
      <div className="p-5 pb-3">
        <PanelTitle title="Resources" subtitle="People, venue, tools and inputs the activity draws on">
          <Button size="sm" icon="plus" disabled={!editing} onClick={() => setAdding(true)}>Add resource</Button>
        </PanelTitle>
      </div>
      <DataTable columns={columns} rows={resources} empty="No resources yet." />
      <p className="border-t border-[var(--glass-divider)] px-5 py-3 text-xs text-ink-500">Resources can be linked to budget items from the Budget tab. TMIS does not manage inventory.</p>
      {adding && <ResourceModal onSave={async (r) => { if (await addResource(r)) notify?.('Resource added'); }} onClose={() => setAdding(false)} />}
    </Panel>
  );
}
