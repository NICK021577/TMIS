const express = require('express');
const Mobile = require('../controller/mobileController');
const Messaging = require('../controller/messagingController');
const authentication = require('../middleware/authentication');

/**
 * The participant (mobile) app. Every route except /register needs the Bearer token from
 * POST /api/users/login { client: 'mobile' } (or from /register). Photos, documents and videos travel inside
 * the body as data URLs, so this router reads larger bodies than the rest of the API.
 */
const router = express.Router();
router.use(express.json({ limit: '32mb' }));

router.post('/register', Mobile.register);

router.use(authentication);

// The participant and their organizations
router.get('/state', Mobile.getState);
router.put('/profile', Mobile.updateProfile);
router.get('/avatar', Mobile.getAvatar);
router.put('/avatar', Mobile.setAvatar);
router.put('/notifications/read', Mobile.readNotifications);
router.post('/join', Mobile.join);
router.post('/invitations/:agencyId/accept', Mobile.answerInvitation(true));
router.post('/invitations/:agencyId/decline', Mobile.answerInvitation(false));
router.get('/agencies/:agencyId', Mobile.getAgency);
router.delete('/agencies/:agencyId', Mobile.leave);
router.post('/agencies/:agencyId/follow', Mobile.follow(true));
router.delete('/agencies/:agencyId/follow', Mobile.follow(false));

// Activities
router.post('/activities/register', Mobile.registerActivity);
router.get('/activities/:id', Mobile.getActivity);
router.get('/submissions', Mobile.getSubmissions);
router.post('/attendance', Mobile.checkIn);
router.post('/feedback', Mobile.submitFeedback);
router.put('/reentry/:activityId', Mobile.submitReentry);
router.post('/outputs', Mobile.addOutput);
router.delete('/outputs/:id', Mobile.removeOutput);
router.get('/files/:kind/:fid', Mobile.getFile);

// Messaging inside one organization (same handlers as the console, as a participant)
const messaging = express.Router({ mergeParams: true });
messaging.use(Mobile.agencyContext);
messaging.get('/', Messaging.list);
messaging.post('/contact', Mobile.contactAgency, Messaging.direct);
messaging.get('/:gid', Messaging.open);
messaging.post('/:gid/messages', Messaging.send);
messaging.patch('/:gid', Messaging.update);
router.use('/agencies/:agencyId/messaging', messaging);

module.exports = router;
