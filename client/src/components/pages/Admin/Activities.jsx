import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { PageWrapper, PageHeader } from '../../layout/PageWrapper';
import { ActionIcon, Badge, Button, Cell, DataTable, Icon, Metric, Modal, Panel, ProgressBar, SearchInput, Select, Tabs } from '../../ui';
import { useConfirm } from '../../modals/confirmContext';
import CreateWizard from '../../activity/CreateWizard';
import { useAuth } from '../../../context/AuthContext';
import { useStore } from '../../../hooks/useStore';
import { formatRange } from '../../../lib/budgetModel';

export default function Activities() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { role } = useAuth();
  const { activities, plans, removePlan, setActivityStatus, activityTypes, notify } = useStore();
  const confirm = useConfirm();
  const isAdmin = role === 'Agency Administrator' || role === 'Super Admin';

  const [query, setQuery] = useState('');
  const [type, setType] = useState('All categories');
  const [tab, setTab] = useState('All');
  const [creating, setCreating] = useState(params.get('new') === '1');
  const [locked, setLocked] = useState(false);
  const [fromPlan, setFromPlan] = useState(null);

  const openCreate = () => (isAdmin ? setCreating(true) : setLocked(true));
  const closeCreate = () => { setCreating(false); if (params.get('new')) setParams({}); };

  // Events planned on the calendar are drafts: they wait here until the full activity form is completed.
  const planDrafts = plans.map((p) => ({
    id: `plan-${p.id}`, planId: p.id, isPlan: true, title: p.title, type: p.type, venue: p.venue, status: 'Draft',
    date: formatRange(p.start, p.end), participants: 0, capacity: 0, plan: p,
  }));

  const rows = [...activities, ...planDrafts].filter(
    (a) =>
      a.title.toLowerCase().includes(query.toLowerCase()) &&
      (type === 'All categories' || a.type === type) &&
      (tab === 'All' || a.status === tab),
  );

  const completePlan = (a) => {
    if (!isAdmin) { setLocked(true); return; }
    const p = a.plan;
    setFromPlan({ planId: p.id, title: p.title, type: p.type, start: p.start, end: p.end, venue: p.venue, funding: p.funding });
  };
  const open = (a) => (a.isPlan ? completePlan(a) : navigate(`/activities/${a.id}`));

  // Status: Automatic follows the dates; Ongoing / Completed can be set by hand, and switched back to Automatic
  const canSetStatus = isAdmin || role === 'Committee Member';
  const changeStatus = async (a, value, done) => {
    if (value === 'Cancelled' && !(await confirm({ tone: 'danger', title: `Cancel “${a.title}”?`, message: 'It stops showing as upcoming or ongoing. You can restore it later.', confirmLabel: 'Cancel activity', cancelLabel: 'Keep it' }))) return;
    if (await setActivityStatus(a.id, value)) notify?.(done);
  };
  const discardPlan = async (a) => {
    if (await confirm({ tone: 'danger', title: `Remove “${a.title}”?`, message: 'The planned event is removed from the calendar.', confirmLabel: 'Remove' })) {
      removePlan(a.planId);
      notify?.('Planned event removed');
    }
  };

  /** Icon actions of one row; each shows its name on hover. */
  const actions = (a) => {
    if (a.isPlan) {
      return (
        <>
          <ActionIcon icon="edit" tone="brand" label="Complete the activity form" onClick={() => completePlan(a)} />
          {isAdmin && <ActionIcon icon="trash" tone="danger" label="Remove planned event" onClick={() => discardPlan(a)} />}
        </>
      );
    }
    const manual = a.statusMode === 'manual';
    const running = ['Upcoming', 'Ongoing', 'Completed'].includes(a.status);
    return (
      <>
        <ActionIcon icon="eye" label="Open activity" onClick={() => open(a)} />
        {canSetStatus && running && (
          <>
            {a.status !== 'Ongoing' && <ActionIcon icon="clock" tone="brand" label="Mark as ongoing" onClick={() => changeStatus(a, 'Ongoing', `${a.title} marked as ongoing`)} />}
            {a.status !== 'Completed' && <ActionIcon icon="check" tone="ok" label="Mark as completed" onClick={() => changeStatus(a, 'Completed', `${a.title} marked as completed`)} />}
            {manual && <ActionIcon icon="refresh" label="Follow the dates again (automatic)" onClick={() => changeStatus(a, 'Automatic', 'Status now follows the dates')} />}
            <ActionIcon icon="close" tone="danger" label="Cancel activity" onClick={() => changeStatus(a, 'Cancelled', `${a.title} cancelled`)} />
          </>
        )}
        {canSetStatus && a.status === 'Draft' && <ActionIcon icon="send" tone="brand" label="Schedule (status follows the dates)" onClick={() => changeStatus(a, 'Automatic', `${a.title} scheduled`)} />}
        {canSetStatus && a.status === 'Cancelled' && <ActionIcon icon="restore" label="Restore (status follows the dates)" onClick={() => changeStatus(a, 'Automatic', `${a.title} restored`)} />}
      </>
    );
  };

  const columns = [
    { key: 'title', label: 'Activity', render: (a) => <Cell title={a.title} sub={a.isPlan ? `${a.type} · From the calendar` : a.type} /> },
    { key: 'date', label: 'Schedule', render: (a) => <span className="whitespace-nowrap text-ink-600">{a.date}</span> },
    {
      key: 'status', label: 'Status',
      render: (a) => (
        <div>
          <Badge value={a.status} />
          {!a.isPlan && a.statusMode === 'manual' && ['Upcoming', 'Ongoing', 'Completed'].includes(a.status) && (
            <small className="mt-0.5 block whitespace-nowrap pl-3.5 text-[11px] text-ink-400">Set by hand</small>
          )}
        </div>
      ),
    },
    {
      key: 'participants', label: 'Participants',
      render: (a) => a.isPlan ? <span className="text-ink-400">—</span> : (
        <div className="w-28">
          <span className="text-xs text-ink-800">{a.participants} / {a.capacity}</span>
          <ProgressBar value={a.capacity ? (a.participants / a.capacity) * 100 : 0} className="mt-1.5" />
        </div>
      ),
    },
    { key: 'venue', label: 'Venue', render: (a) => <span className="text-ink-600">{a.venue}</span> },
    { key: 'actions', label: 'Actions', render: (a) => <div className="flex justify-start gap-0.5">{actions(a)}</div> },
  ];

  return (
    <PageWrapper>
      <PageHeader title="Activity management" subtitle="Plan, coordinate, and monitor your agency’s complete activity lifecycle.">
        <Button icon="plus" onClick={openCreate}>Create activity</Button>
      </PageHeader>

      <div className="mb-6 grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Metric label="All activities" value={activities.length} />
        <Metric label="Upcoming" value={activities.filter((a) => a.status === 'Upcoming').length} />
        <Metric label="Ongoing" value={activities.filter((a) => a.status === 'Ongoing').length} tone="brand" />
        <Metric label="Completed" value={activities.filter((a) => a.status === 'Completed').length} />
      </div>

      <Tabs tabs={['All', 'Upcoming', 'Ongoing', 'Completed', 'Draft', 'Cancelled']} value={tab} onChange={setTab} />

      <Panel pad={false} className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-3 p-4">
          <SearchInput value={query} onChange={setQuery} placeholder="Search activities…" className="w-full sm:w-72" />
          <Select value={type} onChange={(e) => setType(e.target.value)} aria-label="Category" className="sm:ml-auto">
            <option>All categories</option>
            {activityTypes.map((t) => <option key={t}>{t}</option>)}
          </Select>
        </div>
        <DataTable columns={columns} rows={rows} onRowClick={open} empty="Try a different search term or status." />
      </Panel>

      {creating && <CreateWizard onClose={closeCreate} />}
      {fromPlan && <CreateWizard prefill={fromPlan} onCreated={() => removePlan(fromPlan.planId)} onClose={() => setFromPlan(null)} />}
      {locked && (
        <Modal title="Only Agency Administrators can create activities" onClose={() => setLocked(false)} width={440}
          footer={<Button onClick={() => setLocked(false)}>OK</Button>}>
          <div className="flex items-center gap-3 text-[13px] text-ink-600"><Icon name="lock" size={18} className="text-ink-400" />Ask your Agency Administrator to create or approve this activity.</div>
        </Modal>
      )}
    </PageWrapper>
  );
}
