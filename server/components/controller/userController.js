const bcrypt = require('bcryptjs');
const User = require('../models/userModel');
const { HTTP_STATUS } = require('../config/constants');
const { SALT, NODE_ENV } = require('../config/config');
const UserSession = require('../models/userSessionModel');
const {
    ACCESS_TTL_SECONDS, REFRESH_TTL_SECONDS, generateAccessToken, generateRefreshToken, verifyToken, hashId,
} = require('../utils/tokenServices');
const authentication = require('../middleware/authentication');
const { AppError } = require('../middleware/errorHandler');
const { sessionOf } = require('../utils/workspace');

const WEB_COOKIE_MAX_AGE = ACCESS_TTL_SECONDS * 1000; // 24 hours, same as the token

const webCookieOptions = () => ({
    httpOnly: true,
    secure: NODE_ENV === 'production',
    sameSite: NODE_ENV === 'production' ? 'None' : 'Lax',
});

function setWebCookie(response, user, sessionId) {
    response.cookie('token', generateAccessToken(user, sessionId), { ...webCookieOptions(), maxAge: WEB_COOKIE_MAX_AGE });
}

const inSeconds = (seconds) => new Date(Date.now() + seconds * 1000);

/** Opens a session for a sign-in. A web session lasts as long as its token (24 h); a mobile one is extended by each refresh. */
async function openSession(user, client, request) {
    // tidy up this person's sessions that ended more than a week ago
    const old = await UserSession.find({ user_id: user.id });
    const weekAgo = Date.now() - 7 * 86400000;
    const stale = old.filter((s) => new Date(s.revoked_at ?? s.expires_at).getTime() < weekAgo).map((s) => s.id);
    if (stale.length) await UserSession.deleteMany({ id: stale });

    return UserSession.create({
        user_id: user.id,
        client,
        user_agent: String(request.headers['user-agent'] ?? '').slice(0, 255) || null,
        expires_at: inSeconds(client === 'web' ? ACCESS_TTL_SECONDS : REFRESH_TTL_SECONDS),
        last_used_at: new Date(),
    });
}

/** New access + refresh tokens for a mobile session (the previous refresh token stops working). */
async function issueMobileTokens(user, session) {
    const refresh = generateRefreshToken(user, session.id);
    await UserSession.findByIdAndUpdate(session.id, {
        refresh_hash: hashId(refresh.jti),
        expires_at: inSeconds(REFRESH_TTL_SECONDS),
        last_used_at: new Date(),
    });
    return {
        token: generateAccessToken(user, session.id),
        refreshToken: refresh.token,
        expiresIn: ACCESS_TTL_SECONDS,
        refreshExpiresIn: REFRESH_TTL_SECONDS,
    };
}

const revoke = (filter) => UserSession.updateMany({ ...filter, revoked_at: null }, { revoked_at: new Date() });

const UserController = {

    getAllUsers: async (request, response, next) => {
        try {
            const users = await User.find();
            response.status(HTTP_STATUS.OK).json(users);
        } catch (error) {
            next(error);
        }
    },

    registerUser: async (request, response, next) => {
        try {
            const { email, password, first_name, last_name, middle_name, contact } = request.body || {};

            if (!email || !password) {
                throw new AppError('Email and password are required', HTTP_STATUS.BAD_REQUEST);
            }
            if (password.length < 8) {
                throw new AppError('Password must be at least 8 characters', HTTP_STATUS.BAD_REQUEST);
            }

            const user = await User.findByEmail(email);
            if (user) {
                throw new AppError('Email already exists', HTTP_STATUS.CONFLICT);
            }

            const hashedPassword = await bcrypt.hash(password, SALT);
            const newUser = await User.create({
                email,
                password: hashedPassword,
                first_name,
                last_name,
                middle_name,
                contact
            });
            response.status(HTTP_STATUS.CREATED).json(newUser);
        } catch (error) {
            next(error);
        }
    },

    loginUser: async (request, response, next) => {
        try {
            const { email, contact, password, client } = request.body || {};

            if (!email && !contact) {
                throw new AppError('Email or contact is required', HTTP_STATUS.BAD_REQUEST);
            }
            if (!password) {
                throw new AppError('Password is required', HTTP_STATUS.BAD_REQUEST);
            }

            if (!client) {
                throw new AppError('Client is required', HTTP_STATUS.BAD_REQUEST);
            }
            if (!['web', 'mobile'].includes(client)) {
                throw new AppError('Invalid client type', HTTP_STATUS.BAD_REQUEST);
            }

            // password is hidden by default (select: false), so ask for it explicitly
            const filter = email ? { email } : { contact };
            const user = await User.findOne(filter, { select: '+password' });

            if (!user) {
                throw new AppError('Invalid credentials', HTTP_STATUS.UNAUTHORIZED);
            }

            const isMatch = await bcrypt.compare(password, user.password);
            if (!isMatch) {
                throw new AppError('Invalid credentials', HTTP_STATUS.UNAUTHORIZED);
            }

            if (user.status === 'suspended') {
                throw new AppError('Account is suspended', HTTP_STATUS.FORBIDDEN);
            }

            // the web console is for Super Admins and agency staff; work out their role, agency and menus
            // before anything is recorded (participants and people without an agency are refused here)
            const session = client === 'web' ? await sessionOf(user) : null;

            await User.recordSignIn(user.id);

            // never send the password hash back
            const { password: _hidden, ...safeUser } = user;

            if (client === 'web') {
                // Web: token goes in an httpOnly cookie
                const webSession = await openSession(user, 'web', request);
                setWebCookie(response, user, webSession.id);
                return response.status(HTTP_STATUS.OK).json({
                    message: 'Login successful',
                    user: safeUser,
                    session,
                    mustResetPassword: !!user.must_reset_password,
                });
            } else if (client === 'mobile') {
                // Mobile: a 24-hour access token plus a refresh token (POST /api/users/refresh)
                const mobileSession = await openSession(user, 'mobile', request);
                response.status(HTTP_STATUS.OK).json({
                    message: 'Login successful',
                    user: safeUser,
                    ...(await issueMobileTokens(user, mobileSession)),
                });
            } else {
                throw new AppError('Invalid client type', HTTP_STATUS.BAD_REQUEST);
            }
        } catch (error) {
            next(error);
        }
    },

    // GET /api/users/me  - the signed-in person's current role, agency and menus (web console)
    getSession: async (request, response, next) => {
        try {
            const user = await User.findById(request.user.id);
            if (!user || user.status !== 'active') {
                throw new AppError('Session expired. Sign in again.', HTTP_STATUS.UNAUTHORIZED);
            }
            response.status(HTTP_STATUS.OK).json({ session: await sessionOf(user) });
        } catch (error) {
            next(error);
        }
    },

    /**
     * POST /api/users/refresh  { refreshToken }  (mobile, no access token needed)
     * Answers new { token, refreshToken, expiresIn, refreshExpiresIn }. Each refresh token works once:
     * using an old one again ends the session, because it means the token was copied.
     */
    refreshToken: async (request, response, next) => {
        try {
            const payload = verifyToken(String(request.body?.refreshToken ?? ''));
            if (!payload || payload.type !== 'refresh' || !payload.sid || !payload.jti) {
                throw new AppError('Invalid or expired refresh token. Sign in again.', HTTP_STATUS.UNAUTHORIZED);
            }

            const session = await UserSession.findOne({ id: payload.sid, user_id: payload.id });
            if (!session || session.client !== 'mobile' || session.revoked_at || new Date(session.expires_at) <= new Date()) {
                throw new AppError('Your session has ended. Sign in again.', HTTP_STATUS.UNAUTHORIZED);
            }
            if (session.refresh_hash !== hashId(payload.jti)) {
                await revoke({ id: session.id });
                throw new AppError('This refresh token was already used. Sign in again.', HTTP_STATUS.UNAUTHORIZED);
            }

            const user = await User.findById(payload.id);
            if (!user) throw new AppError('Your session has ended. Sign in again.', HTTP_STATUS.UNAUTHORIZED);
            if (user.status === 'suspended') {
                await revoke({ id: session.id });
                throw new AppError('Account is suspended', HTTP_STATUS.FORBIDDEN);
            }

            response.status(HTTP_STATUS.OK).json({ message: 'Token refreshed', ...(await issueMobileTokens(user, session)) });
        } catch (error) {
            next(error);
        }
    },

    /**
     * POST /api/users/logout  - ends this session (this browser or this phone only).
     * Web: the cookie. Mobile: the Bearer token, or { refreshToken } in the body. Always answers 200, even
     * when the session had already ended, so the app can always finish signing out.
     */
    logoutUser: async (request, response, next) => {
        try {
            const access = verifyToken(authentication.tokenOf(request) ?? '');
            const refresh = verifyToken(String(request.body?.refreshToken ?? ''));
            const ended = [access, refresh].filter((p) => p?.sid && p?.id);
            for (const p of ended) await revoke({ id: p.sid, user_id: p.id });

            response.clearCookie('token', webCookieOptions());
            response.status(HTTP_STATUS.OK).json({ message: 'Logged out' });
        } catch (error) {
            next(error);
        }
    },

    // POST /api/users/logout-all  - ends every session of the signed-in person (all browsers and phones)
    logoutAll: async (request, response, next) => {
        try {
            const count = await revoke({ user_id: request.user.id });
            response.clearCookie('token', webCookieOptions());
            response.status(HTTP_STATUS.OK).json({ message: 'Signed out everywhere', sessions: count });
        } catch (error) {
            next(error);
        }
    },

    /**
     * GET /api/users/verify  - checks the token and answers who it belongs to (web and mobile, any role,
     * participants included). Use /api/users/me for the web console's role, agency and menus.
     */
    verifyUser: async (request, response, next) => {
        try {
            const user = await User.findById(request.user.id);
            if (!user) throw new AppError('Your session has ended. Sign in again.', HTTP_STATUS.UNAUTHORIZED);
            const session = await UserSession.findByIdAndUpdate(request.user.sid, { last_used_at: new Date() });
            const { password: _hidden, ...safeUser } = user;
            response.status(HTTP_STATUS.OK).json({
                valid: true,
                user: safeUser,
                role: request.user.role,
                mustResetPassword: !!user.must_reset_password,
                session: { id: session.id, client: session.client, startedAt: session.created_at, expiresAt: session.expires_at },
            });
        } catch (error) {
            next(error);
        }
    },

    // PUT /api/users/me  { firstName, middleName, lastName, contact }  - a person edits their own name and number
    updateMe: async (request, response, next) => {
        try {
            const b = request.body || {};
            const value = (v, label, required) => {
                const t = String(v ?? '').trim();
                if (required && !t) throw new AppError(`${label} is required`, HTTP_STATUS.BAD_REQUEST);
                if (t.length > 100) throw new AppError(`${label} must be at most 100 characters`, HTTP_STATUS.BAD_REQUEST);
                return t || null;
            };
            await User.findByIdAndUpdate(request.user.id, {
                first_name: value(b.firstName, 'First name', true),
                middle_name: value(b.middleName, 'Middle name'),
                last_name: value(b.lastName, 'Last name', true),
                contact: value(b.contact, 'Contact number'),
            });
            const user = await User.findById(request.user.id);
            response.status(HTTP_STATUS.OK).json({ message: 'Profile saved', session: await sessionOf(user) });
        } catch (error) {
            next(error);
        }
    },

    // POST /api/users/change-password  { current, next }  - also clears a temporary password
    changePassword: async (request, response, next) => {
        try {
            const { current, next: newPassword } = request.body || {};

            if (!current || !newPassword) {
                throw new AppError('Current and new password are required', HTTP_STATUS.BAD_REQUEST);
            }
            if (newPassword.length < 8) {
                throw new AppError('Password must be at least 8 characters', HTTP_STATUS.BAD_REQUEST);
            }
            if (newPassword === current) {
                throw new AppError('Choose a password different from the current one', HTTP_STATUS.BAD_REQUEST);
            }

            const user = await User.findById(request.user.id, { select: '+password' });
            if (!user || user.status !== 'active') {
                throw new AppError('Session expired. Sign in again.', HTTP_STATUS.UNAUTHORIZED);
            }

            const isMatch = await bcrypt.compare(current, user.password);
            if (!isMatch) {
                throw new AppError('The current password is incorrect', HTTP_STATUS.BAD_REQUEST);
            }

            await User.findByIdAndUpdate(user.id, {
                password: await bcrypt.hash(newPassword, SALT),
                must_reset_password: false,
            });

            // the person stays signed in here; every other browser and phone is signed out
            await UserSession.updateMany({ user_id: user.id, revoked_at: null }, { revoked_at: new Date() });
            await UserSession.findByIdAndUpdate(request.user.sid, { revoked_at: null });

            const result = { message: 'Password changed' };
            if (request.cookies?.token) {
                setWebCookie(response, user, request.user.sid);
                result.session = await sessionOf(user);
            }
            response.status(HTTP_STATUS.OK).json(result);
        } catch (error) {
            next(error);
        }
    },

    getUserById: async (request, response, next) => {
        try {
            const user = await User.findById(request.params.id);
            if (!user) throw new AppError('User not found', HTTP_STATUS.NOT_FOUND);
            response.status(HTTP_STATUS.OK).json(user);
        } catch (error) {
            next(error);
        }
    },

    deleteUser: async (request, response, next) => {
        try {
            const user = await User.findByIdAndDelete(request.params.id);
            if (!user) throw new AppError('User not found', HTTP_STATUS.NOT_FOUND);
            response.status(HTTP_STATUS.OK).json(user);
        } catch (error) {
            next(error);
        }
    },
}

// Used by the mobile app's sign-up (mobileController.register), which signs the new account in
UserController.openSession = openSession;
UserController.issueMobileTokens = issueMobileTokens;

module.exports = UserController;
