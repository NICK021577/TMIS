const express = require('express');
const WorkspaceController = require('../controller/workspaceController');
const ActivityWorkspace = require('../controller/activityWorkspaceController');
const Messaging = require('../controller/messagingController');
const authentication = require('../middleware/authentication');
const agencyMember = require('../middleware/agencyMember');

const router = express.Router();

// The signed-in person's agency workspace. Images and documents (up to 10 MB) travel inside the body as data URLs.
router.use(express.json({ limit: '16mb' }), authentication, agencyMember);

const admin = agencyMember.allow();                       // Agency Administrator only
const organizers = agencyMember.allow('Committee Member'); // plus the committee that runs activities

router.get('/state', WorkspaceController.getState);

// Settings
router.put('/profile', admin, WorkspaceController.updateProfile);
router.put('/branding', admin, WorkspaceController.updateBranding);
router.post('/categories', admin, WorkspaceController.createCategory);
router.patch('/categories/:id', admin, WorkspaceController.updateCategory);
router.post('/partners', organizers, WorkspaceController.createPartner);
router.patch('/partners/:id', admin, WorkspaceController.updatePartner);
router.post('/funding-sources', admin, WorkspaceController.createFunding);
router.patch('/funding-sources/:id', admin, WorkspaceController.updateFunding);

// Calendar and budget
router.post('/plans', admin, WorkspaceController.createPlan);
router.delete('/plans/:id', admin, WorkspaceController.deletePlan);
router.put('/published', admin, WorkspaceController.setPublished);
router.put('/annual', admin, WorkspaceController.setAnnual);

// Activities
router.post('/activities', admin, WorkspaceController.createActivity);
router.patch('/activities/:id', organizers, WorkspaceController.updateActivity);
router.put('/activities/:id/details', organizers, WorkspaceController.updateDetails);
router.put('/activities/:id/partners', organizers, WorkspaceController.updateActivityPartners);
router.post('/budget-items', admin, WorkspaceController.createBudgetItem);
router.delete('/budget-items/:id', admin, WorkspaceController.deleteBudgetItem);
router.put('/budget-items/:id/actual', admin, WorkspaceController.recordActual);

// Participants
router.post('/participants/invite', organizers, WorkspaceController.invitePerson);
router.post('/invites', admin, WorkspaceController.createInvite);
router.delete('/invites/:id', admin, WorkspaceController.deleteInvite);

// The signed-in person's notifications
router.put('/notifications/read', WorkspaceController.readNotifications);

// Inside one activity. Each write checks the person's role in that activity (activityWorkspaceController).
const A = ActivityWorkspace;
router.get('/activities/:id/workspace', A.getWorkspace);
router.post('/activities/:id/days', A.addDay);
router.delete('/activities/:id/days/:date', A.removeDay);
router.post('/activities/:id/sessions', A.createSession);
router.patch('/activities/:id/sessions/:sid', A.updateSession);
router.delete('/activities/:id/sessions/:sid', A.deleteSession);
router.post('/activities/:id/sessions/:sid/materials', A.addMaterial);
router.delete('/activities/:id/materials/:mid', A.deleteMaterial);
router.post('/activities/:id/staff', A.assignStaff);
router.patch('/activities/:id/staff/:sid', A.updateStaff);
router.delete('/activities/:id/staff/:sid', A.removeStaff);
router.post('/activities/:id/resources', A.createResource);
router.patch('/activities/:id/resources/:rid', A.updateResource);
router.delete('/activities/:id/resources/:rid', A.deleteResource);
router.post('/activities/:id/documents', A.uploadDocument);
router.delete('/activities/:id/documents/:did', A.deleteDocument);
router.post('/activities/:id/attendance-sheets', A.attachSheets);
router.post('/activities/:id/attendance', A.recordAttendance);
router.put('/activities/:id/feedback-forms', A.saveFeedbackForms);
router.post('/activities/:id/reentry/remind', A.remindReentry);
router.put('/activities/:id/certificates/settings', A.saveCertificateSettings);
router.post('/activities/:id/certificates/release', A.releaseCertificates);
router.post('/activities/:id/certificates/file', A.attachCertificate);
router.post('/activities/:id/reports', A.createReport);
router.patch('/activities/:id/reports/:rid', A.setReportStatus);
router.put('/activities/:id/reports/:rid/sections/:key', A.saveReportSection);
router.get('/files/:kind/:fid', A.getFile);

// Messaging
router.get('/messaging', Messaging.list);
router.post('/messaging/groups', Messaging.createGroup);
router.post('/messaging/direct', Messaging.direct);
router.get('/messaging/:gid', Messaging.open);
router.patch('/messaging/:gid', Messaging.update);
router.delete('/messaging/:gid', Messaging.remove);
router.post('/messaging/:gid/messages', Messaging.send);
router.patch('/messaging/:gid/members/:uid', Messaging.updateMember);
router.delete('/messaging/:gid/members/:uid', Messaging.removeMember);

module.exports = router;
