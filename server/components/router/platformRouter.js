const router = require('express').Router();
const PlatformController = require('../controller/platformController');
const authentication = require('../middleware/authentication');
const authorization = require('../middleware/authorization');

// Platform console: Super Admin only
router.use(authentication, authorization('Super Admin'));

router.get('/state', PlatformController.getState);

router.patch('/applications/:id', PlatformController.decideApplication);
router.get('/applications/:id/documents/:docId', PlatformController.getApplicationDocument);

router.post('/agencies', PlatformController.createAgency);
router.patch('/agencies/:id', PlatformController.updateAgency);

router.patch('/users/:id', PlatformController.updateAccount);
router.post('/users/:id/reset-password', PlatformController.resetPassword);

router.patch('/memberships/:id', PlatformController.updateMembership);
router.delete('/memberships/:id', PlatformController.removeMembership);

router.put('/settings', PlatformController.updateSettings);

module.exports = router;
