import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { PageWrapper, PageHeader } from '../../layout/PageWrapper';
import { ActionIcon, Avatar, Button, Icon, Switch } from '../../ui';
import ModerateGroupModal from '../../modals/ModerateGroupModal';
import NewGroupModal from '../../modals/NewGroupModal';
import { useConfirm } from '../../modals/confirmContext';
import { api } from '../../../lib/api';

const isDirectChat = (g) => g?.type === 'Direct message';
const LIST_EVERY_MS = 15000;   // the conversation list refreshes this often while the page is open
const THREAD_EVERY_MS = 5000;  // and the open conversation this often

/** A round avatar for a person, or an icon tile for a group. */
function ChatAvatar({ chat, size = 'md' }) {
  const dim = size === 'lg' ? 'h-20 w-20' : size === 'sm' ? 'h-9 w-9' : 'h-12 w-12';
  return (
    <span className="relative inline-block flex-shrink-0">
      {isDirectChat(chat) ? (
        <Avatar name={chat.name} size={size === 'lg' ? 'lg' : 'md'} className={`${dim} ${size === 'lg' ? 'text-xl' : ''} !ring-0`} />
      ) : (
        <span className={`grid ${dim} place-items-center rounded-full bg-gradient-to-br from-brand-500 to-[#7b61e8] text-white`}><Icon name="users" size={size === 'lg' ? 30 : size === 'sm' ? 15 : 20} /></span>
      )}
    </span>
  );
}

/**
 * Messaging — activity groups, agency-wide groups and direct messages, stored on the server
 * (/api/workspace/messaging). Participants read and answer from the mobile app.
 */
export default function Messaging({ notify }) {
  const confirm = useConfirm();
  const navigate = useNavigate();
  const { state } = useLocation();
  const [groups, setGroups] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [convo, setConvo] = useState(null);
  const [newGroup, setNewGroup] = useState(false);
  const [moderating, setModerating] = useState(false);
  const [showInfo, setShowInfo] = useState(true);
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const endRef = useRef(null);

  const selected = groups.find((g) => g.id === selectedId) ?? null;
  const thread = convo?.id === selectedId ? convo.messages : [];
  const isDirect = isDirectChat(selected);

  const fail = useCallback((err) => notify?.(err.message, 'error'), [notify]);
  const loadList = useCallback(() => api('/workspace/messaging')
    .then((res) => { setGroups(res.groups); setLoaded(true); return res.groups; })
    .catch((err) => { fail(err); setLoaded(true); return null; }), [fail]);
  const loadThread = useCallback((id) => (id == null ? Promise.resolve() : api(`/workspace/messaging/${id}`)
    .then((res) => setConvo(res))
    .catch(fail)), [fail]);

  // First load. Arriving from "Message participant" opens (or starts) a direct conversation with that person.
  const directTo = state?.userId;
  useEffect(() => {
    (async () => {
      if (directTo) {
        try {
          const res = await api('/workspace/messaging/direct', { method: 'POST', body: { userId: directTo } });
          setGroups(res.groups);
          setSelectedId(res.created);
          setLoaded(true);
          navigate('.', { replace: true, state: null });
          return;
        } catch (err) {
          fail(err);
        }
      }
      const list = await loadList();
      if (list?.length) setSelectedId((cur) => cur ?? list[0].id);
    })();
  }, [directTo, loadList, fail, navigate]);

  // Keep the list and the open conversation fresh while the page is open
  useEffect(() => {
    const t = setInterval(loadList, LIST_EVERY_MS);
    return () => clearInterval(t);
  }, [loadList]);
  useEffect(() => {
    loadThread(selectedId);
    const t = setInterval(() => loadThread(selectedId), THREAD_EVERY_MS);
    return () => clearInterval(t);
  }, [selectedId, loadThread]);
  // Opening a conversation marks it read on the server; show that in the list right away
  useEffect(() => {
    if (convo?.id != null) setGroups((l) => l.map((g) => (g.id === convo.id ? { ...g, unread: 0 } : g)));
  }, [convo?.id, convo?.messages.length]);
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [thread.length, selectedId]);

  const createGroup = async (g) => {
    try {
      const res = await api('/workspace/messaging/groups', { method: 'POST', body: g });
      setGroups(res.groups);
      setSelectedId(res.created);
      notify?.(`Group “${res.groups.find((x) => x.id === res.created)?.name ?? g.name}” created`);
    } catch (err) { fail(err); }
  };
  const patchGroup = async (body) => {
    try {
      const res = await api(`/workspace/messaging/${selectedId}`, { method: 'PATCH', body });
      setGroups(res.groups);
      await loadThread(selectedId);
      return true;
    } catch (err) { fail(err); return false; }
  };
  const removeConversation = async () => {
    try {
      const res = await api(`/workspace/messaging/${selectedId}`, { method: 'DELETE' });
      setGroups(res.groups);
      setSelectedId(res.groups[0]?.id ?? null);
      setConvo(null);
      return true;
    } catch (err) { fail(err); return false; }
  };
  const removeDirect = async () => {
    if (!(await confirm({ tone: 'danger', title: `Delete chat with ${selected.name}?`, message: 'The conversation is removed from your list. Messaging them again brings it back.', confirmLabel: 'Delete chat' }))) return;
    if (await removeConversation()) notify?.('Conversation deleted');
  };
  const member = async (userId, method, body) => {
    try {
      await api(`/workspace/messaging/${selectedId}/members/${userId}`, { method, body });
      await Promise.all([loadThread(selectedId), loadList()]);
      return true;
    } catch (err) { fail(err); return false; }
  };

  async function send(e) {
    e.preventDefault();
    const text = draft.trim();
    if (!text || selectedId == null) return;
    setSending(true);
    try {
      await api(`/workspace/messaging/${selectedId}/messages`, { method: 'POST', body: { text } });
      setDraft('');
      await Promise.all([loadThread(selectedId), loadList()]);
    } catch (err) {
      fail(err);
    }
    setSending(false);
  }

  const preview = (g) => g.last ?? { text: isDirectChat(g) ? 'Say hello 👋' : 'No messages yet', time: '' };
  const shown = useMemo(() => groups.filter((g) => g.name.toLowerCase().includes(query.trim().toLowerCase())), [groups, query]);
  const canPost = convo?.id === selectedId ? convo.canPost : true;

  return (
    <PageWrapper>
      <PageHeader eyebrow="Administration" title="Messaging" subtitle="Talk to participants and run agency and activity groups.">
        <Button icon="plus" onClick={() => setNewGroup(true)}>New group</Button>
      </PageHeader>

      <div className="glass flex h-[calc(100vh-210px)] min-h-[520px] overflow-hidden rounded-3xl">
        {/* Conversations */}
        <aside className="flex w-[320px] flex-shrink-0 flex-col border-r border-[var(--glass-divider)] max-md:w-full max-md:border-r-0" aria-label="Conversations">
          <div className="p-4 pb-2">
            <h2 className="mb-3 text-lg font-medium text-ink-950">Chats</h2>
            <label className="glass-inset flex h-10 items-center gap-2 rounded-full px-3.5 text-ink-500">
              <Icon name="search" size={15} />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search chats" aria-label="Search chats" className="min-w-0 flex-1 bg-transparent text-[13px] text-ink-950 outline-none placeholder:text-ink-400" />
            </label>
          </div>
          <ul className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2 pb-2">
            {shown.map((g) => {
              const active = g.id === selectedId;
              const p = preview(g);
              return (
                <li key={g.id}>
                  <button onClick={() => setSelectedId(g.id)} aria-current={active ? 'true' : undefined}
                    className={`flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition-colors ${active ? 'bg-white/90 shadow-[0_4px_14px_rgba(30,70,180,0.10)]' : 'hover:bg-white/55'}`}>
                    <ChatAvatar chat={g} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2">
                        <strong className={`truncate text-[14px] ${g.unread ? 'font-semibold' : 'font-medium'} text-ink-950`}>{g.name}</strong>
                        <small className="flex-shrink-0 text-[11px] text-ink-500">{p.time}</small>
                      </span>
                      <span className="flex items-center justify-between gap-2">
                        <span className={`truncate text-[13px] ${g.unread ? 'font-medium text-ink-900' : 'text-ink-500'}`}>{p.text}</span>
                        {g.muted && <Icon name="eyeOff" size={12} className="flex-shrink-0 text-ink-400" />}
                        {g.unread > 0 && <span className="grid h-5 min-w-5 flex-shrink-0 place-items-center rounded-full bg-brand-600 px-1.5 text-[11px] font-medium text-white">{g.unread}</span>}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
            {loaded && shown.length === 0 && (
              <li className="px-4 py-10 text-center text-[13px] text-ink-500">{query ? `No chats match “${query}”.` : 'No conversations yet. Start a group, or message a participant from Participants.'}</li>
            )}
            {!loaded && <li className="px-4 py-10 text-center text-[13px] text-ink-500">Loading…</li>}
          </ul>
        </aside>

        {/* Conversation */}
        {selected ? (
          <section className="flex min-w-0 flex-1 flex-col max-md:hidden" aria-label={`Conversation with ${selected.name}`}>
            <header className="flex items-center gap-3 border-b border-[var(--glass-divider)] px-5 py-3">
              <ChatAvatar chat={selected} size="sm" />
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-[15px] font-medium text-ink-950">{selected.name}</h2>
                <p className="text-xs text-ink-500">{isDirect ? selected.otherRole || 'Direct message' : `${selected.members} members${selected.adminsOnly ? ' · only admins post' : ''}`}</p>
              </div>
              <ActionIcon icon="more" label={showInfo ? 'Hide details' : 'Show details'} tone={showInfo ? 'brand' : undefined} onClick={() => setShowInfo((v) => !v)} />
            </header>

            <div className="flex-1 overflow-y-auto px-5 py-4">
              {thread.length === 0 ? (
                <div className="grid h-full place-items-center text-center">
                  <div>
                    <ChatAvatar chat={selected} size="lg" />
                    <strong className="mt-3 block text-base font-medium text-ink-950">{selected.name}</strong>
                    <p className="mt-1 text-[13px] text-ink-500">{isDirect ? 'This is the start of your conversation. Say hello.' : 'No messages yet. Start the conversation.'}</p>
                  </div>
                </div>
              ) : (
                <div className="space-y-0.5">
                  {thread.map((m, i) => {
                    const next = thread[i + 1];
                    const prev = thread[i - 1];
                    const first = prev?.userId !== m.userId || prev?.day !== m.day;
                    const last = next?.userId !== m.userId || next?.day !== m.day;
                    return (
                      <div key={m.id}>
                        {prev?.day !== m.day && <p className="mb-4 mt-2 text-center text-[11px] font-medium uppercase tracking-wider text-ink-400">{m.day}</p>}
                        <div className={`flex items-end gap-2 ${m.mine ? 'justify-end' : 'justify-start'} ${first && i > 0 ? 'pt-3' : ''}`}>
                          {!m.mine && (last ? <Avatar name={m.who} size="sm" className="!ring-0" /> : <span className="w-8 flex-shrink-0" />)}
                          <div className={`flex max-w-[68%] flex-col ${m.mine ? 'items-end' : 'items-start'}`}>
                            {!m.mine && !isDirect && first && <small className="mb-0.5 ml-3 text-[11px] text-ink-500">{m.who}</small>}
                            <p title={m.time}
                              className={`whitespace-pre-wrap px-3.5 py-2 text-[14px] leading-snug ${m.mine ? 'bg-gradient-to-br from-brand-600 to-[#6f58e0] text-white' : 'bg-white text-ink-900 shadow-[0_1px_4px_rgba(30,50,120,0.08)]'} ${m.mine ? `rounded-[20px] ${first ? '' : 'rounded-tr-md'} ${last ? '' : 'rounded-br-md'}` : `rounded-[20px] ${first ? '' : 'rounded-tl-md'} ${last ? '' : 'rounded-bl-md'}`}`}>{m.text}</p>
                            {last && <small className="mt-1 px-2 text-[11px] text-ink-400">{m.time}</small>}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              <div ref={endRef} />
            </div>

            <form onSubmit={send} className="flex items-center gap-2 border-t border-[var(--glass-divider)] px-4 py-3">
              <input value={draft} onChange={(e) => setDraft(e.target.value)} aria-label="Message" disabled={!canPost} maxLength={4000}
                placeholder={!canPost ? 'Only group admins can post here' : isDirect ? `Message ${selected.name}…` : 'Write to the group…'}
                className="glass-inset h-11 min-w-0 flex-1 rounded-full px-5 text-[14px] text-ink-950 outline-none placeholder:text-ink-400 focus:bg-white disabled:cursor-not-allowed" />
              <button type="submit" disabled={!draft.trim() || sending || !canPost} aria-label="Send message"
                className="grid h-11 w-11 flex-shrink-0 place-items-center rounded-full bg-brand-600 text-white transition-all hover:bg-brand-700 disabled:bg-ink-200 disabled:text-ink-400"><Icon name="send" size={17} /></button>
            </form>
          </section>
        ) : (
          <section className="grid flex-1 place-items-center text-center max-md:hidden">
            <div>
              <Icon name="users" size={26} className="mx-auto text-ink-400" />
              <p className="mt-2 text-[13px] text-ink-500">{loaded ? 'Pick a conversation, or start a new group.' : 'Loading…'}</p>
            </div>
          </section>
        )}

        {/* Details */}
        {showInfo && selected && (
          <aside className="hidden w-[290px] flex-shrink-0 flex-col overflow-y-auto border-l border-[var(--glass-divider)] p-5 xl:flex" aria-label="Chat details">
            <div className="text-center">
              <ChatAvatar chat={selected} size="lg" />
              <h3 className="mt-3 text-base font-medium text-ink-950">{selected.name}</h3>
              <p className="text-xs text-ink-500">{isDirect ? selected.otherRole || 'Direct message' : `${selected.type} · ${selected.members} members`}</p>
            </div>
            {selected.joined && (
              <div className="mt-5 flex items-center justify-between rounded-2xl bg-white/60 px-4 py-3">
                <span className="text-[13px] text-ink-800">Mute notifications</span>
                <Switch checked={!!selected.muted} onChange={(v) => patchGroup({ muted: v })} label="Mute notifications" />
              </div>
            )}
            {isDirect ? (
              <div className="mt-4 space-y-2">
                <Button variant="danger" className="w-full" icon="trash" onClick={removeDirect}>Delete chat</Button>
              </div>
            ) : (
              <>
                <h4 className="mb-2 mt-6 text-xs font-medium uppercase tracking-wider text-ink-500">Members</h4>
                <ul className="space-y-1">
                  {(convo?.id === selectedId ? convo.members : []).slice(0, 8).map((m) => (
                    <li key={m.userId} className="flex items-center gap-3 rounded-xl px-1 py-1.5">
                      <Avatar name={m.name} size="sm" className="!ring-0" />
                      <span className="min-w-0"><strong className="block truncate text-[13px] font-medium text-ink-950">{m.name}{m.me ? ' (you)' : ''}</strong><small className="text-[11px] text-ink-500">{m.isAdmin ? 'Group admin' : m.role}</small></span>
                    </li>
                  ))}
                </ul>
                {selected.members > 8 && <p className="mt-1 px-1 text-xs text-ink-500">and {selected.members - 8} more</p>}
                {selected.canModerate && <Button variant="secondary" className="mt-5 w-full" icon="shield" onClick={() => setModerating(true)}>Moderate group</Button>}
              </>
            )}
          </aside>
        )}
      </div>

      {newGroup && <NewGroupModal onCreate={createGroup} onClose={() => setNewGroup(false)} />}
      {moderating && selected && convo?.id === selectedId && (
        <ModerateGroupModal
          group={selected} members={convo.members} adminsOnly={convo.adminsOnly} notify={notify} onClose={() => setModerating(false)}
          onAdminsOnly={(v) => patchGroup({ adminsOnly: v })}
          onSilence={(m, silenced) => member(m.userId, 'PATCH', { silenced })}
          onRemove={(m) => member(m.userId, 'DELETE')}
          onDelete={removeConversation}
        />
      )}
    </PageWrapper>
  );
}
