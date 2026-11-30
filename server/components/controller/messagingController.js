const User = require('../models/userModel');
const AgencyRole = require('../models/agencyRoleModel');
const AgencyMembership = require('../models/agencyMembershipModel');
const Activity = require('../models/activityModel');
const Registration = require('../models/registrationModel');
const MessageGroup = require('../models/messageGroupModel');
const GroupMember = require('../models/groupMemberModel');
const Message = require('../models/messageModel');
const { HTTP_STATUS } = require('../config/constants');
const { AppError } = require('../middleware/errorHandler');
const { PARTICIPANT_ROLE } = require('../utils/workspace');
const { fullName, relativeTime, clock, shortDate, isoDate } = require('../utils/format');

/**
 * Messaging in the web console: activity groups, agency-wide groups and direct messages.
 *
 *   GET    /api/workspace/messaging                     the conversations of the signed-in person
 *   GET    /api/workspace/messaging/:gid                one conversation: members and messages (marks it read)
 *   POST   /api/workspace/messaging/groups              { type: 'Activity group' | 'Agency-wide group', name, activityId }
 *   POST   /api/workspace/messaging/direct              { userId }  opens (or reuses) a direct conversation
 *   POST   /api/workspace/messaging/:gid/messages       { text }
 *   PATCH  /api/workspace/messaging/:gid                { name, adminsOnly } (group admins), { muted } (anyone, for themselves)
 *   PATCH  /api/workspace/messaging/:gid/members/:uid   { silenced } (group admins)
 *   DELETE /api/workspace/messaging/:gid/members/:uid   removes a member (group admins), or yourself
 *   DELETE /api/workspace/messaging/:gid                deletes a group (group admins); for a direct chat, leaves it
 *
 * The Agency Administrator sees every group of the agency and moderates all of them.
 */

const SCOPE_LABEL = { activity: 'Activity group', agency: 'Agency-wide group', dm: 'Direct message' };
const MAX_TEXT = 4000;

const bad = (message) => new AppError(message, HTTP_STATUS.BAD_REQUEST);
const toId = (value, what) => {
    const id = Number(value);
    if (!Number.isInteger(id) || id <= 0) throw new AppError(`${what} not found`, HTTP_STATUS.NOT_FOUND);
    return id;
};

/** Everyone in the agency (staff and participants), by user id: { name, role }. */
async function peopleOf(agencyId) {
    const [roles, memberships] = await Promise.all([
        AgencyRole.find({ agency_id: agencyId }),
        AgencyMembership.find({ agency_id: agencyId, status: ['active', 'invited', 'pending'] }),
    ]);
    const roleName = Object.fromEntries(roles.map((r) => [r.id, r.name]));
    const users = memberships.length ? await User.find({ id: memberships.map((m) => m.user_id) }) : [];
    const userById = Object.fromEntries(users.map((u) => [u.id, u]));
    return Object.fromEntries(memberships.filter((m) => userById[m.user_id]).map((m) => {
        const u = userById[m.user_id];
        return [u.id, { name: m.status === 'invited' ? u.email : fullName(u), role: roleName[m.role_id] ?? '', participant: roleName[m.role_id] === PARTICIPANT_ROLE }];
    }));
}

async function groupFor(ctx, gid) {
    const group = await MessageGroup.findOne({ id: toId(gid, 'Conversation'), agency_id: ctx.agencyId, archived: false });
    if (!group) throw new AppError('Conversation not found', HTTP_STATUS.NOT_FOUND);
    const membership = await GroupMember.findOne({ group_id: group.id, user_id: ctx.userId });
    // the Agency Administrator can open any group of the agency (not other people's direct messages)
    if (!membership && !(ctx.isAdmin && group.scope !== 'dm')) throw new AppError('Conversation not found', HTTP_STATUS.NOT_FOUND);
    return { group, membership };
}

const canModerate = (ctx, group, membership) => group.scope !== 'dm' && (ctx.isAdmin || !!membership?.is_admin);

async function addMembers(ctx, groupId, userIds, adminId) {
    const existing = new Set((await GroupMember.find({ group_id: groupId })).map((m) => m.user_id));
    const fresh = [...new Set(userIds)].filter((id) => !existing.has(id));
    if (fresh.length) {
        await GroupMember.insertMany(fresh.map((id) => ({
            agency_id: ctx.agencyId, group_id: groupId, user_id: id, muted: false, is_admin: id === adminId, silenced: false, joined_at: new Date(),
        })));
    }
}

/** The list of conversations, newest activity first. */
async function listOf(ctx) {
    const mine = await GroupMember.find({ user_id: ctx.userId, agency_id: ctx.agencyId });
    const myGroupIds = mine.map((m) => m.group_id);
    let groups = myGroupIds.length ? await MessageGroup.find({ id: myGroupIds, archived: false }) : [];
    if (ctx.isAdmin) {
        const all = await MessageGroup.find({ agency_id: ctx.agencyId, archived: false, scope: ['activity', 'agency'] });
        const have = new Set(groups.map((g) => g.id));
        groups = groups.concat(all.filter((g) => !have.has(g.id)));
    }
    if (!groups.length) return [];
    const ids = groups.map((g) => g.id);
    const [members, messages, people] = await Promise.all([
        GroupMember.find({ group_id: ids }),
        Message.find({ group_id: ids, removed: false }, { sort: { sent_at: 1, id: 1 } }),
        peopleOf(ctx.agencyId),
    ]);
    const membersOf = members.reduce((m, r) => ((m[r.group_id] ??= []).push(r), m), {});
    const messagesOf = messages.reduce((m, r) => ((m[r.group_id] ??= []).push(r), m), {});
    const myRow = Object.fromEntries(mine.map((m) => [m.group_id, m]));

    return groups.map((g) => {
        const list = messagesOf[g.id] ?? [];
        const last = list[list.length - 1];
        const me = myRow[g.id];
        const since = me?.last_read_at ? new Date(me.last_read_at).getTime() : 0;
        const other = g.scope === 'dm' ? (membersOf[g.id] ?? []).find((m) => m.user_id !== ctx.userId) : null;
        return {
            id: g.id,
            name: other ? people[other.user_id]?.name ?? 'Former member' : g.name,
            type: SCOPE_LABEL[g.scope],
            activityId: g.activity_id ?? null,
            otherUserId: other?.user_id ?? null,
            otherRole: other ? people[other.user_id]?.role ?? '' : null,
            members: (membersOf[g.id] ?? []).length,
            unread: me ? list.filter((m) => m.sender_id !== ctx.userId && new Date(m.sent_at).getTime() > since).length : 0,
            muted: !!me?.muted,
            joined: !!me,
            adminsOnly: !!g.admins_only,
            canModerate: canModerate(ctx, g, me),
            last: last ? { text: `${last.sender_id === ctx.userId ? 'You: ' : ''}${last.body}`, time: relativeTime(last.sent_at) } : null,
            at: new Date(last?.sent_at ?? g.created_at).getTime(),
        };
    }).sort((a, b) => b.at - a.at);
}

const MessagingController = {

    list: async (request, response, next) => {
        try {
            response.json({ me: request.agency.userId, groups: await listOf(request.agency) });
        } catch (error) {
            next(error);
        }
    },

    open: async (request, response, next) => {
        try {
            const ctx = request.agency;
            const { group, membership } = await groupFor(ctx, request.params.gid);
            const [members, messages, people] = await Promise.all([
                GroupMember.find({ group_id: group.id }, { sort: { joined_at: 1, id: 1 } }),
                Message.find({ group_id: group.id, removed: false }, { sort: { sent_at: 1, id: 1 }, limit: 500 }),
                peopleOf(ctx.agencyId),
            ]);
            if (membership) await GroupMember.findByIdAndUpdate(membership.id, { last_read_at: new Date() });
            const today = isoDate(new Date());
            response.json({
                id: group.id,
                canModerate: canModerate(ctx, group, membership),
                canPost: !!membership ? !(membership.silenced || (group.admins_only && !canModerate(ctx, group, membership))) : ctx.isAdmin,
                adminsOnly: !!group.admins_only,
                members: members.map((m) => ({
                    userId: m.user_id, name: people[m.user_id]?.name ?? 'Former member', role: people[m.user_id]?.role ?? '',
                    isAdmin: !!m.is_admin, silenced: !!m.silenced, me: m.user_id === ctx.userId,
                })),
                messages: messages.map((m) => ({
                    id: m.id, userId: m.sender_id, who: people[m.sender_id]?.name ?? 'Former member', mine: m.sender_id === ctx.userId, text: m.body,
                    time: clock(m.sent_at), day: isoDate(m.sent_at) === today ? 'Today' : shortDate(m.sent_at),
                })),
            });
        } catch (error) {
            next(error);
        }
    },

    createGroup: async (request, response, next) => {
        try {
            const ctx = request.agency;
            const b = request.body || {};
            const scope = b.type === 'Agency-wide group' ? 'agency' : 'activity';
            let activity = null;
            let members = [ctx.userId];
            if (scope === 'activity') {
                activity = await Activity.findOne({ id: toId(b.activityId, 'Activity'), agency_id: ctx.agencyId });
                if (!activity) throw new AppError('Activity not found', HTTP_STATUS.NOT_FOUND);
                members = members.concat((await Registration.find({ activity_id: activity.id })).map((r) => r.user_id));
            } else {
                // everyone in the agency who is active, staff and participants
                members = members.concat((await AgencyMembership.find({ agency_id: ctx.agencyId, status: 'active' })).map((m) => m.user_id));
            }
            const name = String(b.name ?? '').trim() || activity?.title || '';
            if (!name) throw bad('Enter a group name.');
            if (name.length > 255) throw bad('The group name must be at most 255 characters.');
            const group = await MessageGroup.create({
                agency_id: ctx.agencyId, activity_id: activity?.id ?? null, name, scope, archived: false, admins_only: false, created_by: ctx.userId,
            });
            await addMembers(ctx, group.id, members, ctx.userId);
            response.status(HTTP_STATUS.CREATED).json({ created: group.id, groups: await listOf(ctx) });
        } catch (error) {
            next(error);
        }
    },

    direct: async (request, response, next) => {
        try {
            const ctx = request.agency;
            const otherId = toId((request.body || {}).userId, 'Person');
            if (otherId === ctx.userId) throw bad('Choose someone else to message.');
            const people = await peopleOf(ctx.agencyId);
            if (!people[otherId]) throw new AppError('This person is not in your agency.', HTTP_STATUS.NOT_FOUND);
            // reuse the direct conversation of these two people, also when one of them had left it
            const theirs = (await GroupMember.find({ user_id: otherId, agency_id: ctx.agencyId })).map((m) => m.group_id);
            const dms = theirs.length ? await MessageGroup.find({ id: theirs, scope: 'dm', archived: false }) : [];
            let group = null;
            for (const g of dms) {
                const ids = (await GroupMember.find({ group_id: g.id })).map((m) => m.user_id);
                if (ids.length <= 2 && (ids.includes(ctx.userId) || ids.length === 1)) { group = g; break; }
            }
            if (!group) {
                group = await MessageGroup.create({ agency_id: ctx.agencyId, name: 'Direct message', scope: 'dm', archived: false, admins_only: false, created_by: ctx.userId });
            }
            await addMembers(ctx, group.id, [ctx.userId, otherId], null);
            response.status(HTTP_STATUS.CREATED).json({ created: group.id, groups: await listOf(ctx) });
        } catch (error) {
            next(error);
        }
    },

    send: async (request, response, next) => {
        try {
            const ctx = request.agency;
            const found = await groupFor(ctx, request.params.gid);
            const { group } = found;
            let { membership } = found;
            const body = String((request.body || {}).text ?? '').trim();
            if (!body) throw bad('Write a message first.');
            if (body.length > MAX_TEXT) throw bad(`A message can be at most ${MAX_TEXT} characters.`);
            if (!membership) {
                // the Agency Administrator joins a group the moment they post in it
                await addMembers(ctx, group.id, [ctx.userId], null);
                membership = await GroupMember.findOne({ group_id: group.id, user_id: ctx.userId });
            }
            if (membership.silenced) throw new AppError('A group admin turned off posting for you in this group.', HTTP_STATUS.FORBIDDEN);
            if (group.admins_only && !canModerate(ctx, group, membership)) throw new AppError('Only group admins can post in this group.', HTTP_STATUS.FORBIDDEN);
            const now = new Date();
            await Message.create({ agency_id: ctx.agencyId, group_id: group.id, sender_id: ctx.userId, body, sent_at: now, removed: false });
            await GroupMember.findByIdAndUpdate(membership.id, { last_read_at: now });
            response.status(HTTP_STATUS.CREATED).json({ ok: true });
        } catch (error) {
            next(error);
        }
    },

    update: async (request, response, next) => {
        try {
            const ctx = request.agency;
            const b = request.body || {};
            const { group, membership } = await groupFor(ctx, request.params.gid);
            if (b.muted !== undefined) {
                if (!membership) throw bad('Join the group first.');
                await GroupMember.findByIdAndUpdate(membership.id, { muted: !!b.muted });
            }
            if (b.name !== undefined || b.adminsOnly !== undefined) {
                if (!canModerate(ctx, group, membership)) throw new AppError('Only group admins can change this.', HTTP_STATUS.FORBIDDEN);
                const name = b.name === undefined ? group.name : String(b.name).trim();
                if (!name || name.length > 255) throw bad('Enter a group name of at most 255 characters.');
                await MessageGroup.findByIdAndUpdate(group.id, { name, ...(b.adminsOnly !== undefined ? { admins_only: !!b.adminsOnly } : {}), updated_by: ctx.userId });
            }
            response.json({ groups: await listOf(ctx) });
        } catch (error) {
            next(error);
        }
    },

    updateMember: async (request, response, next) => {
        try {
            const ctx = request.agency;
            const { group, membership } = await groupFor(ctx, request.params.gid);
            if (!canModerate(ctx, group, membership)) throw new AppError('Only group admins can change this.', HTTP_STATUS.FORBIDDEN);
            const row = await GroupMember.findOne({ group_id: group.id, user_id: toId(request.params.uid, 'Member') });
            if (!row) throw new AppError('Member not found', HTTP_STATUS.NOT_FOUND);
            if (row.is_admin) throw bad('Group admins cannot be silenced.');
            await GroupMember.findByIdAndUpdate(row.id, { silenced: !!(request.body || {}).silenced });
            response.json({ ok: true });
        } catch (error) {
            next(error);
        }
    },

    removeMember: async (request, response, next) => {
        try {
            const ctx = request.agency;
            const { group, membership } = await groupFor(ctx, request.params.gid);
            const uid = toId(request.params.uid, 'Member');
            if (uid !== ctx.userId && !canModerate(ctx, group, membership)) throw new AppError('Only group admins can remove members.', HTTP_STATUS.FORBIDDEN);
            const row = await GroupMember.findOne({ group_id: group.id, user_id: uid });
            if (!row) throw new AppError('Member not found', HTTP_STATUS.NOT_FOUND);
            await GroupMember.findByIdAndDelete(row.id);
            response.json({ groups: await listOf(ctx) });
        } catch (error) {
            next(error);
        }
    },

    remove: async (request, response, next) => {
        try {
            const ctx = request.agency;
            const { group, membership } = await groupFor(ctx, request.params.gid);
            if (group.scope === 'dm') {
                // a direct chat is only removed from your own list
                if (membership) await GroupMember.findByIdAndDelete(membership.id);
            } else {
                if (!canModerate(ctx, group, membership)) throw new AppError('Only group admins can delete the group.', HTTP_STATUS.FORBIDDEN);
                await MessageGroup.findByIdAndUpdate(group.id, { archived: true, updated_by: ctx.userId });
            }
            response.json({ groups: await listOf(ctx) });
        } catch (error) {
            next(error);
        }
    },
};

module.exports = MessagingController;
