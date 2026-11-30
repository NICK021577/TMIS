const { Schema, model, models } = require('../utils/Schema');

// One row per sign-in (a browser or a phone). Tokens carry the session id, so signing out
// revokes that session only, and a stolen refresh token stops working once it has been replaced.
// `id` (auto-increment integer primary key) is added automatically by Schema.
const UserSessionModel = new Schema({
    user_id: { type: Number, integer: true, required: true, ref: 'user', onDelete: 'cascade' },
    client: { type: String, required: true, trim: true, maxlength: 10, enum: ['web', 'mobile'] },
    refresh_hash: { type: String, trim: true, maxlength: 64 },   // sha256 of the current refresh token id (mobile only)
    user_agent: { type: String, trim: true, maxlength: 255 },
    expires_at: { type: Date, required: true },
    last_used_at: { type: Date },
    revoked_at: { type: Date },
    created_at: { type: Date, required: true, default: Date.now },
});

module.exports = models.user_session || model('user_session', UserSessionModel);
