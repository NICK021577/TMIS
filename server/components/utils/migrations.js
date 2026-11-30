const { sql } = require('../config/dbConnect');
const ApplicationDocument = require('../models/applicationDocumentModel');
const ParticipantCategory = require('../models/participantCategoryModel');
const Agency = require('../models/agencyModel');
const Activity = require('../models/activityModel');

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
];

async function applyMigrations({ log = false } = {}) {
    for (const step of STEPS) {
        for (const Model of step.models) await Model.ensureTable();
        await step.run();
        if (log) console.log(`Migration applied: ${step.name}`);
    }
}

module.exports = { applyMigrations };
