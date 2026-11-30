import { useState } from 'react';
import { Button, Field, Modal, inputCls } from '../ui';
import { useStore } from '../../hooks/useStore';
import { activityLabel } from '../../lib/budgetModel';

/**
 * NewGroupModal — start a message group for an activity (its registered participants join) or the whole agency
 * (everyone active in it).
 */
export default function NewGroupModal({ onCreate, onClose }) {
  const { activities } = useStore();
  const [name, setName] = useState('');
  const [type, setType] = useState('Activity group');
  const [activityId, setActivityId] = useState(activities[0]?.id ?? '');
  const activity = activities.find((a) => a.id === Number(activityId));
  const finalName = name.trim() || (type === 'Activity group' ? activity?.title ?? '' : '');
  const ok = finalName && (type !== 'Activity group' || activity);
  return (
    <Modal
      title="New group"
      subtitle={type === 'Activity group' ? 'Everyone registered for the activity joins' : 'Everyone active in your agency joins'}
      onClose={onClose}
      width={480}
      footer={<><span /><div className="flex gap-2"><Button variant="secondary" onClick={onClose}>Cancel</Button><Button disabled={!ok} onClick={() => { onCreate({ name: finalName, type, activityId: activity?.id }); onClose(); }}>Create group</Button></div></>}
    >
      <div className="space-y-4 pb-2">
        <Field label="Group type">
          <select className={inputCls} value={type} onChange={(e) => setType(e.target.value)}><option>Activity group</option><option>Agency-wide group</option></select>
        </Field>
        {type === 'Activity group' && (
          <Field label="Activity" hint={activity ? `${activity.participants} registered participant${activity.participants === 1 ? '' : 's'} will be added.` : undefined}>
            <select className={inputCls} value={activityId} onChange={(e) => setActivityId(e.target.value)}>{activities.map((a) => <option key={a.id} value={a.id}>{activityLabel(a, activities)}</option>)}</select>
          </Field>
        )}
        <Field label="Group name" hint={type === 'Activity group' ? 'Leave blank to use the activity name.' : undefined}>
          <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} autoFocus placeholder="e.g. Nursery Management Batch 3" />
        </Field>
      </div>
    </Modal>
  );
}
