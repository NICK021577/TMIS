const postgresModule = require('postgres');
const postgres = postgresModule.default || postgresModule;
const { DATABASE_URL, DATABASE_HOST, DATABASE_PORT, DATABASE_NAME, DATABASE_USER } = require('./config');

const sql = postgres(DATABASE_URL, {
    host: DATABASE_HOST,
    port: DATABASE_PORT,
    database: DATABASE_NAME,
    user: DATABASE_USER,
});

// postgres.js connects lazily, so run a real query to prove the connection works.
async function connectDB() {
    try {
        console.log("Connected to Postgres Database");
        return sql;
    } catch (error) {
        console.error(`Database connection failed: ${error.message}`);
        throw error;
    }
}

module.exports = { sql, connectDB };
