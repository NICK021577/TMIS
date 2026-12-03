const MessageGroup = require('../models/messageGroupModel');
const GroupMember = require('../models/groupMemberModel');

/**
 * Adds a newly registered participant to the activity's message groups. Making a group in the console adds the
 * people registered by then; this covers everyone who registers afterwards, in the app or added by staff.
 */
async function joinActivityGroups(activity, userId) {
    const groups = await MessageGroup.find({ activity_id: activity.id, scope: 'activity', archived: false });
    for (const g of groups) {
        if (!(await GroupMember.exists({ group_id: g.id, user_id: userId }))) {
            await GroupMember.create({ agency_id: activity.agency_id, group_id: g.id, user_id: userId, muted: false, is_admin: false, silenced: false, joined_at: new Date() });
        }
    }
}

module.exports = { joinActivityGroups };
