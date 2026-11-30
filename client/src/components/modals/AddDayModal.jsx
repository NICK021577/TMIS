import { useState } from 'react';
import { Button, Field, Modal, inputCls } from '../ui';

/** The day after an ISO date. */
const nextDay = (iso) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

/** AddDayModal — add another day that needs its own staff assignments. `after` is the activity's last day. */
export default function AddDayModal({ nextNumber, after, taken = [], onAdd, onClose }) {
  const [date, setDate] = useState(after ? nextDay(after) : '');
  const used = taken.includes(date);
  return (
    <Modal
      title="Add another day"
      subtitle={`This becomes Day ${nextNumber} of the activity`}
      onClose={onClose}
      width={420}
      footer={
        <>
          <span />
          <div className="flex gap-2">
            <Button variant="secondary" onClick={onClose}>Cancel</Button>
            <Button disabled={!date || used} onClick={() => { onAdd(date); onClose(); }}>Add day</Button>
          </div>
        </>
      }
    >
      <div className="pb-2">
        <Field label="Date" hint={used ? 'This day is already part of the activity.' : 'Use this when staff are needed on a day that is not yet listed, such as a follow-up or make-up day.'}>
          <input type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} autoFocus />
        </Field>
      </div>
    </Modal>
  );
}
