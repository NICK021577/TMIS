require('dotenv').config();

const DATABASE_URL = process.env.DATABASE_URL;
const DATABASE_HOST = process.env.DATABASE_HOST;
const DATABASE_PORT = process.env.DATABASE_PORT;
const DATABASE_NAME = process.env.DATABASE_NAME;
const DATABASE_USER = process.env.DATABASE_USER;
const PORT = parseInt(process.env.PORT) || 8000;
const SALT = parseInt(process.env.SALT) || 10;
const JWT_SECRET = process.env.JWT_SECRET;
const ALLOWED_ORIGINS = process.env.ALLOWED_ORIGINS ? process.env.ALLOWED_ORIGINS.split(',') : [];
const NODE_ENV = process.env.NODE_ENV || 'development';

module.exports = {
    DATABASE_URL,
    DATABASE_HOST,
    DATABASE_PORT,
    DATABASE_NAME,
    DATABASE_USER,
    PORT,
    SALT,
    JWT_SECRET,
    ALLOWED_ORIGINS,
    NODE_ENV,
};
