import { useEffect, useState } from 'react';
import { PageWrapper, PageHeader } from '../../layout/PageWrapper';
import { Button, Donut, Legend, MeterRow, Metric, Panel, PanelTitle, Select } from '../../ui';
import { useStore } from '../../../hooks/useStore';
import { downloadFile, makePdf } from '../../../lib/download';
import { activityInRange, activityLabel, formatRange } from '../../../lib/budgetModel';
import { participationByType, pctText, totalsOf } from '../../../lib/analytics';
import { CRITERIA_LABELS } from '../../../lib/feedbackStats';
import { ActivityPicker, PeriodFilter } from '../../shared/Filters';

const ALL_TYPES = 'All activity types';
const DEFAULT = { activity: 'all', from: '', to: '', type: ALL_TYPES };

/**
 * Reports & analytics: implementation, participation, attendance and evaluation of the agency's activities.
 * Every figure is computed from the activities matching the filters (records from the server).
 */
export default function Reports({ notify }) {
  const { activities, plans, activityTypes, analytics, reload } = useStore();
  useEffect(() => { reload(); }, [reload]);
  const [draft, setDraft] = useState(DEFAULT);
  const [applied, setApplied] = useState(DEFAULT);
  const filtered = applied.activity !== DEFAULT.activity || applied.type !== DEFAULT.type || !!applied.from || !!applied.to;
  const dirty = JSON.stringify(draft) !== JSON.stringify(applied);

  const matching = activities.filter((a) => (applied.activity === DEFAULT.activity || String(a.id) === applied.activity)
    && (applied.type === ALL_TYPES || a.type === applied.type)
    && activityInRange(a, applied.from, applied.to));
  const periodText = applied.from || applied.to
    ? `${applied.from ? formatRange(applied.from, applied.from) : 'the start'} to ${applied.to ? formatRange(applied.to, applied.to) : 'today onward'}`
    : 'All dates';
  const chosen = activities.find((a) => String(a.id) === applied.activity);
  const invalid = draft.from && draft.to && draft.to < draft.from;

  const totals = totalsOf(matching, analytics);
  const live = matching.filter((a) => a.status !== 'Cancelled');
  const conducted = live.filter((a) => a.status === 'Completed' || a.status === 'Ongoing');
  // planned = the activities plus planned calendar events in the period that are not activities yet
  const plannedEvents = applied.activity === DEFAULT.activity
    ? plans.filter((p) => (applied.type === ALL_TYPES || p.type === applied.type) && (!applied.from || p.end >= applied.from) && (!applied.to || p.start <= applied.to)).length
    : 0;
  const planned = live.length + plannedEvents;
  const conductedPct = planned ? Math.round((conducted.length / planned) * 100) : 0;
  const IMPL = [
    { label: 'Conducted', value: conducted.length, color: 'var(--color-brand-600)' },
    { label: 'Not yet conducted', value: planned - conducted.length, color: 'var(--color-brand-200)' },
  ];

  const metrics = [
    { label: 'Activities conducted', value: String(conducted.length), note: planned ? `${conductedPct}% of ${planned} planned` : 'Nothing planned' },
    { label: 'Total participants', value: String(totals.participants), note: `${totals.registered} registrations` },
    { label: 'Average attendance', value: pctText(totals.attendanceRate), note: totals.sessionsHeld ? `Over ${totals.sessionsHeld} sessions held` : 'No sessions held yet' },
    { label: 'Reentry plans', value: pctText(totals.reentryRate), note: `${totals.reentrySubmitted} plan${totals.reentrySubmitted === 1 ? '' : 's'} submitted` },
  ];
  const byType = participationByType(matching, analytics);
  const evaluation = [
    { label: 'Overall satisfaction', value: totals.rating },
    ...Object.entries(totals.criteria).filter(([, v]) => v != null).map(([k, v]) => ({ label: CRITERIA_LABELS[k], value: v })),
  ].filter((r) => r.value != null);

  const exportReport = () => {
    downloadFile('Activity_Performance_Report.pdf', makePdf('Activity performance report', [
      `Period: ${periodText}`, `Activity: ${chosen ? activityLabel(chosen, activities) : 'All activities'}`, `Type: ${applied.type}`, '',
      ...metrics.map((m) => `${m.label}: ${m.value} (${m.note})`), '',
      'Participation by activity type:', ...(byType.length ? byType.map((r) => `  ${r.label}: ${r.count} participants`) : ['  None recorded']), '',
      totals.rating == null ? 'Evaluation: no feedback yet' : `Evaluation score: ${totals.rating.toFixed(2)} / 5.0 from ${totals.responses} responses`,
      ...evaluation.slice(1).map((r) => `  ${r.label}: ${r.value.toFixed(2)} / 5`),
    ]));
    notify?.('Activity performance report downloaded as PDF');
  };

  return (
    <PageWrapper>
      <PageHeader eyebrow="Workspace" title="Reports & analytics" subtitle="Measure implementation, participation, attendance, and training outcomes.">
        <Button icon="download" onClick={exportReport}>Export report</Button>
      </PageHeader>

      <Panel className="mb-5 flex flex-wrap items-center gap-3 !px-5 !py-3">
        <PeriodFilter from={draft.from} to={draft.to} onChange={(p) => setDraft({ ...draft, ...p })} />
        <ActivityPicker activities={activities} value={draft.activity} onChange={(v) => setDraft({ ...draft, activity: v })} />
        <Select aria-label="Type" value={draft.type} onChange={(e) => setDraft({ ...draft, type: e.target.value })}>
          <option>{ALL_TYPES}</option>
          {activityTypes.map((t) => <option key={t}>{t}</option>)}
        </Select>
        <div className="flex gap-2 sm:ml-auto">
          {(filtered || dirty) && <Button variant="ghost" onClick={() => { setDraft(DEFAULT); setApplied(DEFAULT); }}>Reset</Button>}
          <Button variant="secondary" disabled={!dirty || invalid} onClick={() => { setApplied(draft); notify?.('Filters applied'); }}>Apply filters</Button>
        </div>
      </Panel>

      <div className="mb-5 grid grid-cols-2 gap-4 xl:grid-cols-4">
        {metrics.map((m) => <Metric key={m.label} label={m.label} value={m.value} note={m.note} />)}
      </div>

      <div className="mb-5 grid grid-cols-1 gap-4 xl:grid-cols-[1.6fr_1fr]">
        <Panel>
          <PanelTitle title="Participation by activity type" subtitle={`Unique participants, ${periodText.toLowerCase()}`} />
          <ul className="space-y-4">
            {byType.map((r) => <MeterRow key={r.label} label={r.label} value={r.pct} display={r.count} />)}
            {!byType.length && <li className="text-[13px] text-ink-500">No participants registered in these activities yet.</li>}
          </ul>
        </Panel>

        <Panel>
          <PanelTitle title="Planned vs. conducted" subtitle="Activities and planned events in this selection" />
          <div className="flex flex-col items-center gap-5 2xl:flex-row">
            <Donut data={IMPL} size={170} thickness={24} label={`${conducted.length} of ${planned} conducted`}>
              <strong className="text-[26px] font-medium leading-none tracking-[-0.8px] text-ink-950">{conductedPct}%</strong>
              <small className="mt-1 text-[11px] text-ink-500">conducted</small>
            </Donut>
            <div className="w-full min-w-0 flex-1"><Legend data={IMPL} /></div>
          </div>
        </Panel>
      </div>

      <Panel>
        <PanelTitle title="Evaluation overview" subtitle="Participant feedback on the sessions of these activities" />
        {totals.rating == null ? (
          <p className="text-[13px] text-ink-500">No participant feedback yet. Ratings appear here once participants answer the session feedback forms in the mobile app.</p>
        ) : (
          <div className="grid items-center gap-8 lg:grid-cols-[220px_1fr]">
            <div className="glass-inset rounded-2xl p-5 text-center">
              <strong className="block text-5xl font-medium leading-none tracking-[-2px] text-brand-700">{totals.rating.toFixed(2)}</strong>
              <span className="mt-1 block text-[13px] text-ink-600">out of 5.0</span>
              <small className="mt-1 block text-xs text-ink-500">Based on {totals.responses} responses ({pctText(totals.feedbackRate)} response rate)</small>
            </div>
            <ul className="space-y-4">
              {evaluation.map((r) => <MeterRow key={r.label} label={r.label} value={(r.value / 5) * 100} display={r.value.toFixed(1)} labelWidth={200} />)}
            </ul>
          </div>
        )}
      </Panel>
    </PageWrapper>
  );
}
