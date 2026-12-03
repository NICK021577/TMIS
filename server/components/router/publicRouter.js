const express = require('express');
const { PublicController } = require('../controller/publicController');

const router = express.Router();

// No sign-in needed. Applications carry their documents inside the JSON body (base64), so this
// router reads larger bodies than the rest of the API. It is mounted before the 1 MB parser in server.js.
router.use(express.json({ limit: '40mb' }));

router.get('/registration-rules', PublicController.getRegistrationRules);
router.post('/certificates/verify', PublicController.verifyCertificate);
router.post('/applications', PublicController.submitApplication);
// Agency logos and cover photos (shown on public agency pages, so no sign-in)
router.get('/files/branding/:name', PublicController.getBrandingFile);

module.exports = router;
