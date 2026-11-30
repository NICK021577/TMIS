import { useState } from 'react';
import { Button, Field, Modal, inputCls } from '../ui';
import { ACTIVITY_ROLE_HELP, STAFF_ROLES } from '../../lib/activityAccess';

/**
 * AssignStaffModal — assign one person to a specific day of the activity.
 * `people` are the agency's console users not yet on this day: [{ userId, name, email, role }].
 */
export default function AssignStaffModal({ day, people, onAssign, onClose }) {
  const [f, setF] = useState({ userId: people[0]?.userId ?? '', role: STAFF_ROLES[0], duty: '' });
  const person = people.find((p) => p.userId === Number(f.userId));
  const ok = person && f.duty.trim();
  return (
    <Modal
      title="Assign staff"
      subtitle={`Day ${day.n} · ${day.label}`}
      onClose={onClose}
      width={480}
      footer={
        <>
          <span />
          <div className="flex gap-2">
            <Button variant="secondary" onClick={onClose}>Cancel</Button>
            <Button disabled={!ok} onClick={() => { onAssign(day.n, { userId: person.userId, name: person.name, role: f.role, duty: f.duty.trim() }); onClose(); }}>Assign</Button>
          </div>
        </>
      }
    >
      <div className="space-y-4 pb-2">
        <Field label="Staff member" hint={people.length ? 'People who use the web console of your agency. They get a notification and can accept or decline.' : 'Everyone in your agency is already assigned to this day. Add people in Agency settings → Users.'}>
          <select className={inputCls} value={f.userId} onChange={(e) => setF({ ...f, userId: e.target.value })} disabled={!people.length}>
            {people.map((p) => <option key={p.userId} value={p.userId}>{p.name} · {p.role}</option>)}
          </select>
        </Field>
        <Field label="Role in this activity" hint={ACTIVITY_ROLE_HELP.find(([r]) => r === f.role)?.[1]}>
          <select className={inputCls} value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>
            {STAFF_ROLES.map((r) => <option key={r}>{r}</option>)}
          </select>
        </Field>
        <Field label="Responsibility on this day" hint="For example: registration desk, demo farm sessions, logistics.">
          <input className={inputCls} value={f.duty} onChange={(e) => setF({ ...f, duty: e.target.value })} autoFocus />
        </Field>
      </div>
    </Modal>
  );
}
