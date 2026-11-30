const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const { JWT_SECRET } = require("../config/config");

/** Access tokens (web cookie and mobile bearer) are valid for 24 hours. */
const ACCESS_TTL_SECONDS = 24 * 60 * 60;
/** A mobile session stays open for 30 days after its last refresh. */
const REFRESH_TTL_SECONDS = 30 * 24 * 60 * 60;

function generateToken(payload, expiresIn = ACCESS_TTL_SECONDS) {
    return jwt.sign(payload, JWT_SECRET, {
        algorithm: "HS256",
        expiresIn
    });
}

/** Access token of a session: { id, email, role, sid, type: 'access' } */
function generateAccessToken(user, sessionId) {
    return generateToken({
        id: user.id,
        email: user.email,
        role: user.is_super_admin ? "Super Admin" : "User",
        sid: sessionId,
        type: "access",
    }, ACCESS_TTL_SECONDS);
}

/** Refresh token of a mobile session. Returns { token, jti }; only a hash of `jti` is stored. */
function generateRefreshToken(user, sessionId) {
    const jti = crypto.randomUUID();
    const token = generateToken({ id: user.id, sid: sessionId, jti, type: "refresh" }, REFRESH_TTL_SECONDS);
    return { token, jti };
}

/** Verifies a token and returns its payload, or null when it is invalid or expired. */
function verifyToken(token) {
    try {
        return jwt.verify(token, JWT_SECRET, { algorithms: ["HS256"] });
    } catch {
        return null;
    }
}

const hashId = (value) => crypto.createHash("sha256").update(String(value)).digest("hex");

module.exports = {
    ACCESS_TTL_SECONDS,
    REFRESH_TTL_SECONDS,
    generateToken,
    generateAccessToken,
    generateRefreshToken,
    verifyToken,
    hashId,
};
