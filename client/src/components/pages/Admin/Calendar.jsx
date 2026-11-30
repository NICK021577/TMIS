import { useConfirm } from '../../modals/confirmContext';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PageWrapper, PageHeader } from '../../layout/PageWrapper';
import { Badge, Button, Callout, Drawer, Field, IconButton, KeyValue, Modal, Panel, Select, Switch, inputCls } from '../../ui';
import { useAuth } from '../../../context/AuthContext';
import { useStore } from '../../../hooks/useStore';
import CreateWizard from '../../activity/CreateWizard';
import { MONTH_NAMES, buildEvents, formatRange, overlapsFor, peso, todayIso } from '../../../lib/budgetModel';

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const isoOf = (y, m, d) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const TYPE_COLOR = {
  'Skills Training':    { chip: 'bg-emerald-100 text-emerald-800', dot: 'bg-emerald-400' },
  'Extension Activity': { chip: 'bg-sky-100 text-sky-800',         dot: 'bg-sky-400' },
  Seminar:              { chip: 'bg-amber-100 text-amber-800',     dot: 'bg-amber-400' },
  Workshop:             { chip: 'bg-violet-100 text-violet-800',   dot: 'bg-violet-400' },
};
const colorOf = (t) => TYPE_COLOR[t] ?? { chip: 'bg-white text-ink-700', dot: 'bg-ink-400' };

function PlanModal({ onClose }) {
  const { addPlan, notify, fundingNames, activityTypes: ACTIVITY_TYPES } = useStore();
  const [f, setF] = useState({ title: '', type: ACTIVITY_TYPES[0], funding: fundingNames[0] ?? '', start: '', end: '', venue: '' });
  const ok = f.title.trim() && f.start && f.end && f.end >= f.start;
  return (
    <Modal title="Plan event" subtitle="Reserve dates on the annual calendar. Turn it into a full activity later." onClose={onClose} width={520}
      footer={<><span /><div className="flex gap-2"><Button variant="secondary" onClick={onClose}>Cancel</Button><Button disabled={!ok} onClick={() => { addPlan({ ...f, title: f.title.trim() }); notify?.('Event added to the calendar'); onClose(); }}>Add to calendar</Button></div></>}>
      <div className="space-y-4 pb-2">
        <Field label="Title"><input className={inputCls} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} autoFocus /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Type"><select className={inputCls} value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>{ACTIVITY_TYPES.map((t) => <option key={t}>{t}</option>)}</select></Field>
          <Field label="Funding source"><select className={inputCls} value={f.funding} onChange={(e) => setF({ ...f, funding: e.target.value })}>{fundingNames.map((t) => <option key={t}>{t}</option>)}</select></Field>
          <Field label="Start"><input type="date" className={inputCls} value={f.start} onChange={(e) => setF({ ...f, start: e.target.value, end: f.end && f.end < e.target.value ? e.target.value : f.end })} /></Field>
          <Field label="End"><input type="date" min={f.start} className={inputCls} value={f.end} onChange={(e) => setF({ ...f, end: e.target.value })} /></Field>
        </div>
        <Field label="Venue"><input className={inputCls} value={f.venue} onChange={(e) => setF({ ...f, venue: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

function EventDrawer({ event, events, isAdmin, onClose, onTurnInto }) {
  const navigate = useNavigate();
  const { removePlan, setEventPublished, notify } = useStore();
  const confirm = useConfirm();
  const over = overlapsFor(event, events);
  const real = !!event.activityId;
  const isDraft = event.status === 'Planned' && real;

  return (
    <Drawer
      title={event.title}
      subtitle={`${event.type} · ${formatRange(event.start, event.end)}`}
      onClose={onClose}
      footer={real ? (
        <Button onClick={() => navigate(`/activities/${event.activityId}`)}>Open activity</Button>
      ) : isAdmin ? (
        <>
          <Button variant="secondary" onClick={async () => { if (await confirm({ tone: 'danger', title: 'Remove this planned event?', message: `“${event.title}” will be taken off the calendar and out of Activities drafts.`, confirmLabel: 'Remove event' })) { removePlan(event.planId); notify?.('Planned event removed'); onClose(); } }}>Remove</Button>
          <Button onClick={() => onTurnInto(event)}>Complete activity form</Button>
        </>
      ) : null}
    >
      <KeyValue rows={[
        ['Status', <Badge key="s" value={event.status} />],
        ['Venue', event.venue],
        ['Funding source', event.funding],
        ['Allocated budget', event.estimated ? peso(event.estimated) : '—'],
      ]} />
      {over.length > 0 && (
        <Callout tone="warn" icon="alert">
          <strong className="block">Overlaps with</strong>
          {over.map((o) => o.title).join(', ')}
          <span className="mt-1 block text-xs">Overlap is a warning, not a block.</span>
        </Callout>
      )}
      <div className="glass-inset flex items-center justify-between gap-4 rounded-2xl p-4">
        <div>
          <strong className="block text-[13px] font-medium text-ink-950">Publish to participants</strong>
          <small className="text-xs text-ink-500">Budget figures are never shown to participants.</small>
        </div>
        <Switch checked={event.published} onChange={(v) => setEventPublished(event.key, v)} label="Publish to participants" />
      </div>
      {isDraft && <p className="text-xs text-ink-500">Draft activities show as Planned and are never published.</p>}
      {!real && <p className="text-xs text-ink-500">This planned event is also listed under Activities, in Draft. Open it there to fill in the full activity form.</p>}
    </Drawer>
  );
}

export default function Calendar() {
  const { role } = useAuth();
  const { activities, items, plans, published, removePlan, allFundingNames, activityTypes: ACTIVITY_TYPES } = useStore();
  const isAdmin = role === 'Agency Administrator' || role === 'Super Admin';

  // Opens on the current month; the arrows move across years
  const today = todayIso();
  const [{ year: YEAR, month }, setView] = useState(() => ({ year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) - 1 }));
  const shiftMonth = (by) => setView(({ year, month: m }) => {
    const n = year * 12 + m + by;
    return { year: Math.floor(n / 12), month: ((n % 12) + 12) % 12 };
  });
  const iso = (m, d) => isoOf(YEAR, m, d);
  const inYear = (e) => e.start.slice(0, 4) <= String(YEAR) && e.end.slice(0, 4) >= String(YEAR);
  const [type, setType] = useState('All types');
  const [status, setStatus] = useState('All statuses');
  const [funding, setFunding] = useState('All funding');
  const [openKey, setOpenKey] = useState(null);
  const [planning, setPlanning] = useState(false);
  const [wizard, setWizard] = useState(null);
  const [scope, setScope] = useState('month');

  const all = useMemo(() => buildEvents(activities, plans, items, published), [activities, plans, items, published]);
  const events = all.filter((e) => (type === 'All types' || e.type === type) && (status === 'All statuses' || e.status === status) && (funding === 'All funding' || e.funding === funding));
  const monthStart = iso(month, 1);
  const monthEnd = iso(month, new Date(YEAR, month + 1, 0).getDate());
  const monthEvents = events.filter((e) => e.start <= monthEnd && e.end >= monthStart);
  const open = all.find((e) => e.key === openKey);
  const listEvents = scope === 'year' ? events.filter(inYear) : monthEvents;

  const first = new Date(YEAR, month, 1).getDay();
  const days = new Date(YEAR, month + 1, 0).getDate();
  const cells = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  const eventsOn = (d) => events.filter((e) => iso(month, d) >= e.start && iso(month, d) <= e.end);
  const committed = monthEvents.reduce((s, e) => s + e.estimated, 0);
  const overlapDays = cells.filter((d) => d && eventsOn(d).length > 1).length;

  return (
    <PageWrapper>
      <PageHeader title="Annual calendar" subtitle="PRRI’s year at a glance. Planned entries are listed as drafts under Activities, ready to complete.">
        {isAdmin && <Button icon="plus" onClick={() => setPlanning(true)}>Plan event</Button>}
      </PageHeader>

      <Panel className="mb-4 flex flex-wrap items-center gap-3 !px-5 !py-3">
        <Select value={type} onChange={(e) => setType(e.target.value)} aria-label="Type"><option>All types</option>{ACTIVITY_TYPES.map((t) => <option key={t}>{t}</option>)}</Select>
        <Select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status"><option>All statuses</option>{['Planned', 'Upcoming', 'Ongoing', 'Completed'].map((t) => <option key={t}>{t}</option>)}</Select>
        <Select value={funding} onChange={(e) => setFunding(e.target.value)} aria-label="Funding"><option>All funding</option>{allFundingNames.map((t) => <option key={t}>{t}</option>)}</Select>
        <ul className="ml-auto hidden flex-wrap gap-x-4 gap-y-1 text-xs text-ink-600 lg:flex">
          {ACTIVITY_TYPES.map((t) => <li key={t} className="flex items-center gap-1.5"><i className={`h-2 w-2 rounded-sm ${colorOf(t).dot}`} />{t}</li>)}
        </ul>
      </Panel>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[340px_1fr]">
        {/* Left, smaller: events list. Matches the height of the calendar beside it and scrolls inside. */}
        <div className="relative min-h-[360px]">
          <Panel pad={false} className="flex flex-col overflow-hidden xl:absolute xl:inset-0">
            <div className="flex-shrink-0 p-5 pb-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-sm font-medium text-ink-950">{scope === 'year' ? `All events ${YEAR}` : `${MONTH_NAMES[month]} events`}</h2>
                  <p className="mt-0.5 text-xs text-ink-500">
                    {listEvents.length ? `${listEvents.length} event${listEvents.length > 1 ? 's' : ''} · ${peso(listEvents.reduce((s, e) => s + e.estimated, 0))} allocated` : 'Nothing scheduled'}
                  </p>
                </div>
              </div>
              <div role="tablist" aria-label="Events shown" className="glass-inset mt-3 inline-flex rounded-full p-0.5">
                {[['month', MONTH_NAMES[month]], ['year', 'Whole year']].map(([id, label]) => (
                  <button key={id} role="tab" aria-selected={scope === id} onClick={() => setScope(id)}
                    className={`rounded-full px-3.5 py-1.5 text-xs transition-colors ${scope === id ? 'bg-white font-medium text-ink-950 shadow-sm' : 'text-ink-500 hover:text-ink-950'}`}>{label}</button>
                ))}
              </div>
            </div>

            {listEvents.length ? (
              <ul className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2 pb-3">
                {listEvents.map((e, i) => {
                  const m = Number(e.start.slice(5, 7)) - 1;
                  const newMonth = scope === 'year' && (i === 0 || Number(listEvents[i - 1].start.slice(5, 7)) - 1 !== m);
                  return (
                    <li key={e.key}>
                      {newMonth && <p className="px-3 pb-1 pt-3 text-[11px] font-medium uppercase tracking-wide text-ink-500">{MONTH_NAMES[m]}</p>}
                      <button onClick={() => { setOpenKey(e.key); if (scope === 'year') setMonth(m); }} className="flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-white/60">
                        <span className="glass-inset grid h-11 w-11 flex-shrink-0 place-content-center rounded-xl text-center">
                          <strong className="block text-[15px] font-medium leading-none text-brand-800">{Number(e.start.slice(8))}</strong>
                          <span className="mt-0.5 block text-[9px] uppercase text-ink-500">{MONTH_NAMES[m].slice(0, 3)}</span>
                        </span>
                        <span className="min-w-0 flex-1">
                          <strong className="block text-[13px] font-medium leading-snug text-ink-950">{e.title}</strong>
                          <span className="mt-0.5 flex items-center gap-1.5 text-xs text-ink-500"><i className={`h-1.5 w-1.5 rounded-full ${colorOf(e.type).dot}`} />{e.type}</span>
                          <span className="mt-0.5 block text-xs text-ink-500">{formatRange(e.start, e.end)}</span>
                        </span>
                        <Badge value={e.status} className="mt-0.5" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className="px-5 pb-6 text-[13px] text-ink-500">
                <Callout tone="warn">Nothing is scheduled in {MONTH_NAMES[month]}.{isAdmin && ' Use Plan event to reserve dates.'}</Callout>
              </div>
            )}
          </Panel>
        </div>

        {/* Right, bigger: month grid */}
        <Panel>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <IconButton icon="back" label="Previous month" size={32} onClick={() => shiftMonth(-1)} />
              <h2 className="min-w-[132px] text-center text-[15px] font-medium text-ink-950">{MONTH_NAMES[month]} {YEAR}</h2>
              <IconButton icon="arrow" label="Next month" size={32} onClick={() => shiftMonth(1)} />
            </div>
            {overlapDays > 0 && <Badge value={`${overlapDays} day${overlapDays > 1 ? 's' : ''} with overlapping events`} tone="warn" variant="pill" />}
          </div>

          <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] text-ink-500">{DOW.map((d) => <span key={d} className="py-1">{d}</span>)}</div>
          <div className="mt-1 grid grid-cols-7 gap-1.5">
            {cells.map((d, i) => {
              if (!d) return <span key={`b${i}`} />;
              const ev = eventsOn(d);
              const isToday = iso(month, d) === today;
              const overlap = ev.length > 1;
              return (
                <div key={d} title={overlap ? `Overlap: ${ev.map((e) => e.title).join(', ')}` : undefined}
                  className={`min-h-[96px] rounded-2xl p-1.5 text-left ${overlap ? 'bg-amber-100/60 ring-1 ring-amber-200' : 'glass-inset'} ${isToday ? '!ring-2 !ring-brand-500' : ''}`}>
                  <div className="flex items-center justify-between">
                    <span className={`grid h-6 w-6 place-items-center rounded-full text-xs ${isToday ? 'bg-brand-600 text-white' : 'text-ink-800'}`}>{d}</span>
                    {overlap && <span className="text-[10px] text-amber-700">Overlap</span>}
                  </div>
                  <div className="mt-1 space-y-0.5">
                    {ev.slice(0, 2).map((e) => (
                      <button key={e.key} onClick={() => setOpenKey(e.key)} className={`block w-full truncate rounded-md px-1.5 py-0.5 text-left text-[10px] ${colorOf(e.type).chip}`}>{e.title}</button>
                    ))}
                    {ev.length > 2 && <span className="text-[10px] text-ink-500">+{ev.length - 2} more</span>}
                  </div>
                </div>
              );
            })}
          </div>
        </Panel>
      </div>

      {open && <EventDrawer key={open.key} event={open} events={all} isAdmin={isAdmin} onClose={() => setOpenKey(null)}
        onTurnInto={(e) => { setWizard({ planId: e.planId, title: e.title, type: e.type, start: e.start, end: e.end, venue: e.venue, funding: e.funding }); setOpenKey(null); }} />}
      {planning && <PlanModal onClose={() => setPlanning(false)} />}
      {wizard && <CreateWizard prefill={wizard} onCreated={() => removePlan(wizard.planId)} onClose={() => setWizard(null)} />}
    </PageWrapper>
  );
}
