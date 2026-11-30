const PlatformSetting = require('../models/platformSettingModel');

/**
 * Platform-wide settings (Super Admin → Global settings), one platform_setting row per key.
 * A key that was never saved falls back to these defaults (same values as the console's first draft).
 */
const DEFAULT_SETTINGS = {
    certificate: { minAttendance: 80, requireFeedback: true, requireReentryPlan: true },

    // Upload rules for the Documents step of Register your agency
    registration: { fileTypes: { pdf: true, jpg: true, png: true }, maxMb: 5 },

    emails: {
        approved: { subject: 'Your UniFyle workspace for {{agency_name}} is ready', body: 'Hello {{contact_name}},\n\nGood news. Your application was approved and the workspace for {{agency_name}} has been created. You are its first Agency Administrator.\n\nSign in to finish setting up your agency:\n{{sign_in_link}}\n\nWelcome to UniFyle.' },
        rejected: { subject: 'Update on your UniFyle application', body: 'Hello {{contact_name}},\n\nThank you for applying on behalf of {{agency_name}}. We are unable to approve the application at this time.\n\nReason: {{reason}}\n\nYou are welcome to apply again once this is addressed.' },
        needsInfo: { subject: 'We need more information for {{agency_name}}', body: 'Hello {{contact_name}},\n\nWe are reviewing the application for {{agency_name}} and need a little more information:\n\n{{reason}}\n\nPlease reply to this email or resubmit your documents.' },
        invitation: { subject: 'You have been invited to {{agency_name}} on UniFyle', body: 'Hello {{contact_name}},\n\nYou have been invited to join {{agency_name}} on UniFyle. Use the link below to create your account:\n{{sign_in_link}}\n\nThe link expires in 7 days.' },
    },

    security: { minLength: 10, requireNumber: true, requireSymbol: false, sessionMinutes: 30, require2fa: true, maxAttempts: 5, lockoutMinutes: 15 },
};
const SETTING_KEYS = Object.keys(DEFAULT_SETTINGS);

/** Every setting, saved values over defaults. */
async function getSettings() {
    const rows = await PlatformSetting.find({ key: SETTING_KEYS });
    const saved = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    return Object.fromEntries(SETTING_KEYS.map((k) => [k, saved[k] ?? DEFAULT_SETTINGS[k]]));
}

async function getSetting(key) {
    const row = await PlatformSetting.findById(key);
    return row?.value ?? DEFAULT_SETTINGS[key];
}

async function saveSetting(key, value, actorId) {
    if (await PlatformSetting.exists({ key })) {
        return PlatformSetting.findByIdAndUpdate(key, { value, updated_by: actorId });
    }
    return PlatformSetting.create({ key, value, created_by: actorId });
}

/** Allowed extensions and size limit for registration documents. */
async function registrationRules() {
    const { fileTypes = {}, maxMb = 5 } = await getSetting('registration');
    const ext = [];
    if (fileTypes.pdf) ext.push('pdf');
    if (fileTypes.jpg) ext.push('jpg', 'jpeg');
    if (fileTypes.png) ext.push('png');
    return { ext: ext.length ? ext : ['pdf'], maxMb: Number(maxMb) > 0 ? Number(maxMb) : 5 };
}

module.exports = { DEFAULT_SETTINGS, SETTING_KEYS, getSettings, getSetting, saveSetting, registrationRules };
