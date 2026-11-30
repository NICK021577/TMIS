const { Schema, model, models } = require('../utils/Schema');

// Mirrors the `feedback_answer` table in db/schema.sql.
// `id` (auto-increment integer primary key) is added automatically by Schema.
const FeedbackAnswerModel = new Schema({
    agency_id: { type: Number, integer: true, required: true, ref: 'agency' },
    feedback_id: { type: Number, integer: true, required: true, ref: 'feedback', onDelete: 'cascade' },
    question_id: { type: Number, integer: true, required: true, ref: 'feedback_question' },
    rating_value: { type: Number, integer: true }, // 1-5, 0-10 (scale10), or 1 / 0 for thumbs up / down
    text_value: { type: String, trim: true }, // written answer or chosen option
    tags: { type: Schema.Types.Mixed }, // quick tags picked on a thumbs question
}, { unique: [['feedback_id', 'question_id']] });

module.exports = models.feedback_answer || model('feedback_answer', FeedbackAnswerModel);
