import { useState } from 'react';
import { Button, Field, Modal, inputCls } from '../ui';

const TYPES = ['People', 'Venue', 'Tools', 'Inputs', 'Other'];
const STATUSES = ['Confirmed', 'Partial', 'Pending'];

/** ResourceModal — add a resource (people, venue, tools, inputs) the activity draws on, with how many are set aside. */
export default function ResourceModal({ onSave, onClose }) {
  const [f, setF] = useState({ type: TYPES[0], resource: '', needed: '', allocated: '', unit: '', status: STATUSES[0] });
  const set = (p) => setF((x) => ({ ...x, ...p }));
  const needed = Number(f.needed);
  const allocated = Number(f.allocated);
  const ok = f.resource.trim() && needed > 0 && f.allocated !== '' && allocated >= 0;
  return (
    <Modal
      title="Add resource"
      subtitle="People, venue, tools and inputs the activity draws on"
      onClose={onClose}
      width={500}
      footer={<><span /><div className="flex gap-2"><Button variant="secondary" onClick={onClose}>Cancel</Button><Button disabled={!ok} onClick={() => { onSave({ type: f.type, resource: f.resource.trim(), needed, allocated, unit: f.unit.trim(), status: f.status }); onClose(); }}>Add resource</Button></div></>}
    >
      <div className="space-y-4 pb-2">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Type"><select className={inputCls} value={f.type} onChange={(e) => set({ type: e.target.value })}>{TYPES.map((t) => <option key={t}>{t}</option>)}</select></Field>
          <Field label="Status"><select className={inputCls} value={f.status} onChange={(e) => set({ status: e.target.value })}>{STATUSES.map((t) => <option key={t}>{t}</option>)}</select></Field>
        </div>
        <Field label="Resource"><input className={inputCls} value={f.resource} onChange={(e) => set({ resource: e.target.value })} autoFocus placeholder="e.g. Projector and screen" /></Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Needed"><input type="number" min="1" className={inputCls} value={f.needed} onChange={(e) => set({ needed: e.target.value })} /></Field>
          <Field label="Allocated" hint={needed > 0 && allocated > needed ? 'More than needed.' : undefined}><input type="number" min="0" className={inputCls} value={f.allocated} onChange={(e) => set({ allocated: e.target.value })} /></Field>
          <Field label="Unit"><input className={inputCls} value={f.unit} onChange={(e) => set({ unit: e.target.value })} placeholder="e.g. bags" /></Field>
        </div>
      </div>
    </Modal>
  );
}
