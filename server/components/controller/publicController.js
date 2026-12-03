const fs = require('fs/promises');
const Agency = require('../models/agencyModel');
const AgencyApplication = require('../models/agencyApplicationModel');
const ApplicationDocument = require('../models/applicationDocumentModel');
const Activity = require('../models/activityModel');
const Certificate = require('../models/certificateModel');
const User = require('../models/userModel');
const { HTTP_STATUS } = require('../config/constants');
const { AppError } = require('../middleware/errorHandler');
const { AGENCY_TYPE, DOC_SLOT, OPEN_APPLICATION } = require('../utils/labels');
const { saveUpload, uploadPath, sendUpload } = require('../utils/files');
const { registrationRules } = require('../utils/platformSettings');

/**
 * Pages anyone can use without signing in: Register your agency.
 */

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^(09|\+639)\d{9}$/;
const NAME_PATTERN = /^[\p{L}][\p{L}\s.'-]*$/u;

/** Organization types whose official email domain stands in for the proof-of-entity document (client/src/lib/verification.js). */
const AUTO_DOMAIN = { 'Government Agency': 'gov.ph', 'Educational Institution': 'edu.ph' };

function emailHasDomain(email, suffix) {
    const domain = String(email).split('@')[1]?.trim().toLowerCase();
    return !!domain && (domain === suffix || domain.endsWith(`.${suffix}`));
}

/** Document slots that must be attached for this type and email. */
function requiredSlots(type, email) {
    const auto = AUTO_DOMAIN[type] && emailHasDomain(email, AUTO_DOMAIN[type]);
    return ['authority', ...(auto ? [] : ['entity']), 'validId'];
}

const reference = (app) => `APP-${new Date(app.submitted_at).getFullYear()}-${String(app.id).padStart(4, '0')}`;

/** Certificate numbers can be guessed, so checks are limited: 20 per address per 10 minutes. */
const checks = new Map();
function limit(address) {
    const now = Date.now();
    const recent = (checks.get(address) ?? []).filter((t) => now - t < 10 * 60 * 1000);
    if (recent.length >= 20) throw new AppError('Too many checks. Try again in a few minutes.', 429);
    checks.set(address, [...recent, now]);
}

const PublicController = {

    /**
     * POST /api/public/certificates/verify  { number, lastName }
     * Confirms a certificate for someone holding it. Both must match, so a number alone reveals no name.
     */
    verifyCertificate: async (request, response, next) => {
        try {
            limit(request.ip);
            const number = String(request.body?.number ?? '').trim().slice(0, 64);
            const lastName = String(request.body?.lastName ?? '').trim().toLowerCase().slice(0, 100);
            if (!number || !lastName) throw new AppError('Enter the certificate number and the last name.', HTTP_STATUS.BAD_REQUEST);

            const cert = await Certificate.findOne({ certificate_no: number });
            const holder = cert ? await User.findById(cert.user_id) : null;
            if (!cert || cert.status === 'eligible' || !holder || holder.last_name.trim().toLowerCase() !== lastName) {
                return response.status(HTTP_STATUS.OK).json({ found: false });
            }
            const [activity, agency] = await Promise.all([Activity.findById(cert.activity_id), Agency.findById(cert.agency_id)]);
            response.status(HTTP_STATUS.OK).json({
                found: true,
                valid: cert.status === 'released',
                number: cert.certificate_no,
                name: [holder.first_name, holder.last_name].filter(Boolean).join(' '),
                activity: activity?.title ?? '',
                agency: agency?.name ?? '',
                releasedAt: cert.released_at,
            });
        } catch (error) {
            next(error);
        }
    },

    // GET /api/public/registration-rules  -> { ext: ['pdf', ...], maxMb }
    getRegistrationRules: async (request, response, next) => {
        try {
            response.status(HTTP_STATUS.OK).json(await registrationRules());
        } catch (error) {
            next(error);
        }
    },

    // GET /api/public/files/branding/:name
    getBrandingFile: async (request, response, next) => {
        try {
            const name = String(request.params.name);
            if (!/^[0-9a-f-]{36}\.(png|jpg|webp)$/.test(name)) throw new AppError('File not found', HTTP_STATUS.NOT_FOUND);
            response.setHeader('Cache-Control', 'public, max-age=86400');
            await sendUpload(response, `branding/${name}`, name, { inline: true });
        } catch (error) {
            next(error);
        }
    },

    /**
     * POST /api/public/applications
     * { agency, acronym, type, region, firstName, middleName, lastName, email, phone,
     *   documents: [{ slot: 'authority' | 'entity' | 'validId' | 'moa', kind: 'Endorsement letter', name, data: 'data:...;base64,...' }] }
     * Creates a Pending application for the Super Admin to review. Returns { reference, id }.
     */
    submitApplication: async (request, response, next) => {
        const saved = [];
        try {
            const body = request.body || {};
            const text = (key, max) => String(body[key] ?? '').trim().slice(0, max);
            const form = {
                agency: text('agency', 255),
                acronym: text('acronym', 32).toUpperCase(),
                type: text('type', 32),
                region: text('region', 64),
                firstName: text('firstName', 100),
                middleName: text('middleName', 100),
                lastName: text('lastName', 100),
                email: text('email', 255).toLowerCase(),
                phone: text('phone', 32).replace(/[\s-]/g, ''),
            };

            const errors = {};
            if (!form.agency) errors.agency = 'Enter the agency name.';
            if (!form.acronym) errors.acronym = 'Enter the acronym.';
            if (!AGENCY_TYPE[form.type]) errors.type = 'Choose the type of organization.';
            if (!form.region) errors.region = 'Choose your region.';
            if (!NAME_PATTERN.test(form.firstName)) errors.firstName = 'Enter a first name (letters only).';
            if (form.middleName && !NAME_PATTERN.test(form.middleName)) errors.middleName = 'Letters only.';
            if (!NAME_PATTERN.test(form.lastName)) errors.lastName = 'Enter a last name (letters only).';
            if (!EMAIL_PATTERN.test(form.email)) errors.email = 'Enter a valid email address.';
            if (!PHONE_PATTERN.test(form.phone)) errors.phone = 'Use 09XX XXX XXXX or +63 9XX XXX XXXX.';
            if (Object.keys(errors).length) throw new AppError(Object.values(errors)[0], HTTP_STATUS.BAD_REQUEST, errors);

            // One document per slot; required slots depend on the organization type and the contact's email
            const documents = Array.isArray(body.documents) ? body.documents : [];
            const bySlot = {};
            for (const d of documents) {
                if (!DOC_SLOT[d?.slot]) throw new AppError('Unknown document.', HTTP_STATUS.BAD_REQUEST);
                if (bySlot[d.slot]) throw new AppError('Attach one file per document.', HTTP_STATUS.BAD_REQUEST);
                bySlot[d.slot] = d;
            }
            const missing = requiredSlots(form.type, form.email).filter((s) => !bySlot[s]);
            if (missing.length) {
                throw new AppError('A required document is missing. Go back to Documents and attach it.', HTTP_STATUS.BAD_REQUEST,
                    Object.fromEntries(missing.map((s) => [s, 'Required'])));
            }

            // An agency is registered once
            if (await Agency.exists({ short_name: form.acronym }) || await Agency.exists({ name: form.agency })) {
                throw new AppError('This agency is already on UniFyle. Ask its Agency Administrator to add you.', HTTP_STATUS.CONFLICT);
            }
            const open = (await AgencyApplication.find({ status: OPEN_APPLICATION }))
                .find((a) => a.acronym.toUpperCase() === form.acronym || a.agency_name.toLowerCase() === form.agency.toLowerCase());
            if (open) {
                throw new AppError(`An application for this agency is already being reviewed (reference ${reference(open)}).`, HTTP_STATUS.CONFLICT);
            }

            const rules = await registrationRules();
            for (const [slot, d] of Object.entries(bySlot)) {
                const file = await saveUpload(d, { folder: 'applications', allowed: rules.ext, maxBytes: rules.maxMb * 1048576, label: d.name || 'A document' });
                saved.push({ slot, kind: String(d.kind ?? '').trim().slice(0, 100) || null, ...file });
            }

            const application = await AgencyApplication.create({
                agency_name: form.agency,
                acronym: form.acronym,
                agency_type: form.type,
                region: form.region,
                contact_first_name: form.firstName,
                contact_middle_name: form.middleName || null,
                contact_last_name: form.lastName,
                contact_email: form.email,
                contact_phone: form.phone,
                status: 'pending',
                submitted_at: new Date(),
            });
            if (saved.length) {
                await ApplicationDocument.insertMany(saved.map((f) => ({
                    application_id: application.id,
                    doc_kind: DOC_SLOT[f.slot],
                    doc_label: f.kind,
                    file_name: f.file_name,
                    file_ref: f.file_ref,
                    size_bytes: f.size_bytes,
                })));
            }

            response.status(HTTP_STATUS.CREATED).json({ id: application.id, reference: reference(application) });
        } catch (error) {
            // nothing was recorded, so the stored files are not needed
            await Promise.all(saved.map((f) => fs.unlink(uploadPath(f.file_ref)).catch(() => {})));
            next(error);
        }
    },
};

module.exports = { PublicController, reference, requiredSlots };
