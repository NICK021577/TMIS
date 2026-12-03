const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });
const { sql } = require('../config/dbConnect');

/**
 * Removes the participant app's demo data (seedMobile.js) so `npm run db:seed` can add it fresh, with dates around today.
 *   npm run db:reset-mobile
 * Deletes the app's sample activities (found by their activity codes) with everything inside them, and the sample
 * participant's own records. Agencies, staff accounts and other data are kept.
 */
const CODES = [
    'PRRI-RT01', 'PRRI-RN02', 'PRRI-BW01', 'PRRI-PD03', 'MAES-FL01', 'MAES-CB02', 'DARFO9-FS01', 'PCA-SN01', 'PCA-CP03',
    'BFAR-TP01', 'BFAR-FR02', 'DOST9-SF01', 'DOST9-FP04', 'ATI9-LS01', 'ATI9-AE05', 'WMSU-DL01',
];
const EMAIL = 'ronaldrichards@gmail.com';

async function main() {
    await sql.begin(async (tx) => {
        const acts = (await tx`select id from activity where join_code in ${tx(CODES)}`).map((r) => r.id).concat(0);
        const sessions = (await tx`select id from session where activity_id in ${tx(acts)}`).map((r) => r.id).concat(0);
        const groups = (await tx`select id from message_group where activity_id in ${tx(acts)}`).map((r) => r.id).concat(0);
        const [user] = await tx`select id from "user" where email = ${EMAIL}`;
        const uid = user?.id ?? 0;
        // direct conversations the participant started
        const dms = (await tx`select g.id from message_group g join group_member m on m.group_id = g.id where g.scope = 'dm' and m.user_id = ${uid}`).map((r) => r.id);
        const allGroups = groups.concat(dms);

        await tx`delete from message where group_id in ${tx(allGroups)}`;
        await tx`delete from group_member where group_id in ${tx(allGroups)} or user_id = ${uid}`;
        await tx`delete from message_group where id in ${tx(allGroups)}`;
        await tx`delete from feedback_answer where feedback_id in (select id from feedback where session_id in ${tx(sessions)} or user_id = ${uid})`;
        await tx`delete from feedback where session_id in ${tx(sessions)} or user_id = ${uid}`;
        await tx`delete from attendance where session_id in ${tx(sessions)} or user_id = ${uid}`;
        for (const table of ['feedback_question', 'material', 'reentry_plan', 'output_submission', 'certificate', 'certificate_rule', 'staffing', 'resource', 'document',
            'activity_objective', 'activity_outcome', 'activity_partner', 'registration']) {
            await tx`delete from ${tx(table)} where activity_id in ${tx(acts)}`;
        }
        for (const table of ['reentry_plan', 'output_submission', 'certificate', 'registration', 'notification', 'invitation_redemption', 'agency_follower', 'agency_membership']) {
            await tx`delete from ${tx(table)} where user_id = ${uid}`;
        }
        await tx`delete from notification where link in ${tx(acts.map((id) => `/activities/${id}`))}`;
        await tx`delete from session where activity_id in ${tx(acts)}`;
        await tx`delete from activity where id in ${tx(acts)}`;
        await tx`update participant_profile set avatar_url = null where user_id = ${uid}`;
        console.log(`Removed ${acts.length - 1} sample activities and the records of ${EMAIL}.`);
    });
}

main()
    .catch((error) => {
        console.error('Reset failed:', error.message);
        process.exitCode = 1;
    })
    .finally(() => sql.end());
