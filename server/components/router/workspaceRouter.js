const express = require('express');
const WorkspaceController = require('../controller/workspaceController');
const authentication = require('../middleware/authentication');
const agencyMember = require('../middleware/agencyMember');

const router = express.Router();

// The signed-in person's agency workspace. Branding images travel inside the body, so allow a few MB.
router.use(express.json({ limit: '12mb' }), authentication, agencyMember);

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

module.exports = router;
