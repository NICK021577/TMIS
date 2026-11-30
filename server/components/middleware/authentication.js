const { HTTP_STATUS } = require("../config/constants");
const { sql } = require("../config/dbConnect");
const UserSession = require("../models/userSessionModel");
const { verifyToken } = require("../utils/tokenServices");

/** The token sent with the request: the web console's httpOnly cookie, or the mobile app's Bearer header. */
function tokenOf(request) {
  if (request.cookies?.token) return request.cookies.token;
  const authHeader = request.headers.authorization;
  return authHeader?.startsWith("Bearer ") ? authHeader.substring(7) : null;
}

const deny = (response, status, message) => response.status(status).json({ success: false, message });

/**
 * Lets the request through only with a valid access token whose session is still open
 * (not signed out, not expired) and whose account is not suspended.
 * Sets request.user = { id, email, role, sid, client }.
 */
const authentication = async (request, response, next) => {
  const token = tokenOf(request);
  if (!token) return deny(response, HTTP_STATUS.UNAUTHORIZED, "Authentication required");

  const payload = verifyToken(token);
  if (!payload || payload.type !== "access" || !payload.sid) {
    return deny(response, HTTP_STATUS.UNAUTHORIZED, "Invalid or expired token.");
  }

  try {
    await UserSession.ensureTable();
    const [row] = await sql`
      select s.client, s.expires_at, s.revoked_at, u.email, u.status, u.is_super_admin
      from user_session s join "user" u on u.id = s.user_id
      where s.id = ${payload.sid} and s.user_id = ${payload.id}`;

    if (!row || row.revoked_at || new Date(row.expires_at) <= new Date()) {
      return deny(response, HTTP_STATUS.UNAUTHORIZED, "Your session has ended. Sign in again.");
    }
    if (row.status === "suspended") {
      return deny(response, HTTP_STATUS.FORBIDDEN, "Account is suspended");
    }

    request.user = {
      id: payload.id,
      email: row.email,
      role: row.is_super_admin ? "Super Admin" : "User",
      sid: payload.sid,
      client: row.client,
    };
    next();
  } catch (error) {
    next(error);
  }
};

authentication.tokenOf = tokenOf;

module.exports = authentication;
