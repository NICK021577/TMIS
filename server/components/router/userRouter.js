const router = require('express').Router();
const UserController = require('../controller/userController');
const authentication = require('../middleware/authentication');
const authorization = require('../middleware/authorization');

// public
router.post('/register', UserController.registerUser);
router.post('/login', UserController.loginUser);
router.post('/logout', UserController.logoutUser);      // ends this session (cookie, Bearer token or refreshToken)
router.post('/refresh', UserController.refreshToken);   // mobile: new access + refresh token

// logged-in users (keep these above '/:id')
router.get('/me', authentication, UserController.getSession);          // web console: role, agency, menus
router.put('/me', authentication, UserController.updateMe);            // a person's own name and number
router.get('/verify', authentication, UserController.verifyUser);      // any client: is this token valid, and whose is it
router.post('/logout-all', authentication, UserController.logoutAll);  // ends every session of this person
router.post('/change-password', authentication, UserController.changePassword);
router.get('/:id', authentication, UserController.getUserById);

// Super Admin only
router.get('/', authentication, authorization('Super Admin'), UserController.getAllUsers);
router.delete('/:id', authentication, authorization('Super Admin'), UserController.deleteUser);

module.exports = router;
