const { sql } = require('../config/dbConnect');
const ApplicationDocument = require('../models/applicationDocumentModel');
const ParticipantCategory = require('../models/participantCategoryModel');
const Agency = require('../models/agencyModel');
const Activity = require('../models/activityModel');
const Session = require('../models/sessionModel');
const Document = require('../models/documentModel');
const FeedbackQuestion = require('../models/feedbackQuestionModel');
const FeedbackAnswer = require('../models/feedbackAnswerModel');

/** Adds a column unless it is already there (quietly, without a Postgres notice). */
async function addColumn(table, column, definition) {
    const [found] = await sql`select 1 from information_schema.columns
        where table_schema = current_schema() and table_name = ${table} and column_name = ${column}`;
    if (!found) await sql.unsafe(`alter table "${table}" add column "${column}" ${definition}`);
}

/**
 * Models create missing tables, but never change a table that already exists.
 * Each step below brings an existing table up to date with its model. Every step is safe to run again.
 */
const STEPS = [
    {
        name: 'application_document: proof-of-entity documents and the kind of document uploaded',
        models: [ApplicationDocument],
        run: async () => {
            await sql`alter table application_document drop constraint if exists application_document_doc_kind_check`;
            await sql`alter table application_document add constraint application_document_doc_kind_check
                check (doc_kind in ('auth_letter', 'entity_proof', 'valid_id', 'moa'))`;
            await addColumn('application_document', 'doc_label', 'varchar(100)');
        },
    },
    {
        name: 'participant_category: archived',
        models: [ParticipantCategory],
        run: () => addColumn('participant_category', 'archived', 'boolean not null default false'),
    },
    {
        name: 'agency: description and brand (Settings → Branding)',
        models: [Agency],
        run: async () => {
            await addColumn('agency', 'description', 'text');
            await addColumn('agency', 'brand', 'jsonb');
        },
    },
    {
        name: 'activity: details (lead, partner summary, documentation, program flow)',
        models: [Activity],
        run: () => addColumn('activity', 'details', 'jsonb'),
    },
    {
        name: 'session: several sessions in one AM or PM',
        models: [Session],
        run: async () => {
            const [old] = await sql`select 1 from pg_constraint
                where conrelid = to_regclass('session') and conname = 'session_activity_id_session_date_period_key'`;
            if (old) await sql`alter table session drop constraint session_activity_id_session_date_period_key`;
        },
    },
    {
        name: 'document: paper attendance sheets',
        models: [Document],
        run: async () => {
            await addColumn('document', 'attendance_date', 'date');
            await addColumn('document', 'period', "varchar(10) check (period in ('AM', 'PM'))");
            await addColumn('document', 'note', 'varchar(255)');
        },
    },
    {
        name: 'feedback: one form per day, new question types and quick tags',
        models: [FeedbackQuestion, FeedbackAnswer],
        run: async () => {
            await addColumn('feedback_question', 'form_date', 'date');
            await sql`alter table feedback_question drop constraint if exists feedback_question_qtype_check`;
            await sql`alter table feedback_question add constraint feedback_question_qtype_check
                check (qtype in ('rating', 'stars', 'emoji', 'agree', 'scale10', 'thumbs', 'choice', 'text'))`;
            await addColumn('feedback_answer', 'tags', 'jsonb');
        },
    },
];

async function applyMigrations({ log = false } = {}) {
    for (const step of STEPS) {
        for (const Model of step.models) await Model.ensureTable();
        await step.run();
        if (log) console.log(`Migration applied: ${step.name}`);
    }
}

module.exports = { applyMigrations };
