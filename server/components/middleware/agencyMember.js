const { HTTP_STATUS } = require("../config/constants");
const { workspacesOf, ADMIN_ROLE } = require("../utils/workspace");

/**
 * Lets through anyone who works in an agency from the web console (any role except Participant),
 * and records which agency and role. Use after `authentication`.
 * Sets request.agency = { agencyId, shortName, membershipId, userId, roleName, isAdmin }.
 * The agency is the same one the console signed them in to (their oldest active membership).
 */
const agencyMember = async (request, response, next) => {
  try {
    const { workspaces } = await workspacesOf(request.user.id);
    const current = workspaces[0];

    if (!current) {
      return response.status(HTTP_STATUS.FORBIDDEN).json({
        success: false,
        message: "No agency access. Ask your Agency Administrator to add you.",
      });
    }

    request.agency = {
      agencyId: current.agency.id,
      shortName: current.agency.short_name,
      membershipId: current.membership.id,
      userId: request.user.id,
      roleName: current.role.name,
      isAdmin: current.role.name === ADMIN_ROLE,
    };
    next();
  } catch (error) {
    next(error);
  }
};

/** Use after `agencyMember`: only these roles may continue (the Agency Administrator always may). */
agencyMember.allow = (...roles) => (request, response, next) => {
  const { roleName, isAdmin } = request.agency;
  if (isAdmin || roles.includes(roleName)) return next();
  return response.status(HTTP_STATUS.FORBIDDEN).json({
    success: false,
    message: "Your role cannot change this. Ask your Agency Administrator.",
  });
};

module.exports = agencyMember;
