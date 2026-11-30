import { ActionIcon, Avatar, Badge, Button, Modal, Switch } from '../ui';
import { useConfirm } from './confirmContext';

/**
 * ModerateGroupModal — posting rules and members of a message group. Every change is saved right away.
 *   members      [{ userId, name, role, isAdmin, silenced, me }]
 *   onAdminsOnly(on), onSilence(member, silenced), onRemove(member), onDelete()   each resolves to true when saved
 */
export default function ModerateGroupModal({ group, members, adminsOnly, onAdminsOnly, onSilence, onRemove, onDelete, onClose, notify }) {
  const confirm = useConfirm();

  const remove = async (m) => {
    if (!(await confirm({ tone: 'danger', title: `Remove ${m.name}?`, message: `They will no longer see messages in “${group.name}”.`, confirmLabel: 'Remove member' }))) return;
    if (await onRemove(m)) notify?.(`${m.name} removed`);
  };
  const del = async () => {
    if (await confirm({ tone: 'danger', title: `Delete “${group.name}”?`, message: 'The group and its messages will be removed for everyone.', detail: 'This cannot be undone.', confirmLabel: 'Delete group' })) {
      if (await onDelete()) { onClose(); notify?.('Group deleted'); }
    }
  };

  return (
    <Modal
      title="Moderate group"
      subtitle={`${group.name} · ${members.length} members`}
      onClose={onClose}
      width={520}
      footer={<><Button variant="danger" onClick={del}>Delete group</Button><Button onClick={onClose}>Done</Button></>}
    >
      <div className="space-y-4 pb-2">
        <label className="glass-inset flex items-center justify-between gap-4 rounded-2xl px-4 py-3">
          <span><strong className="block text-[13px] font-medium text-ink-950">Only admins can post</strong><small className="text-xs text-ink-500">Members can read but not reply.</small></span>
          <Switch checked={adminsOnly} onChange={onAdminsOnly} label="Only admins can post" />
        </label>
        <ul className="max-h-[360px] space-y-1.5 overflow-y-auto">
          {members.map((m) => (
            <li key={m.userId} className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-white/50">
              <Avatar name={m.name} size="sm" />
              <span className="min-w-0 flex-1"><strong className="block truncate text-[13px] font-medium text-ink-950">{m.name}{m.me ? ' (you)' : ''}</strong><small className="text-[11px] text-ink-500">{m.role}</small></span>
              {m.isAdmin ? <Badge value="Admin" tone="info" variant="pill" /> : (
                <>
                  {m.silenced && <Badge value="Cannot post" tone="warn" variant="pill" />}
                  <ActionIcon icon={m.silenced ? 'bell' : 'eyeOff'} label={m.silenced ? 'Let them post again' : 'Stop them posting'} onClick={() => onSilence(m, !m.silenced)} />
                  <ActionIcon icon="trash" tone="danger" label="Remove from group" onClick={() => remove(m)} />
                </>
              )}
            </li>
          ))}
        </ul>
      </div>
    </Modal>
  );
}
