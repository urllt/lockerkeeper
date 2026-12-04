/** Helpers for the account endpoints (see accounts.pb.js). */

function teamByInvite(app, key) {
  if (!key || key.length < 16) throw new NotFoundError("Dieser Einladungslink ist ungültig oder abgelaufen.");
  try {
    return app.findFirstRecordByData("teams", "invite_key", key);
  } catch (_) {
    throw new NotFoundError("Dieser Einladungslink ist ungültig oder abgelaufen.");
  }
}

/** Role ticks of the member linked to a login ([] if not linked). */
function rolesOfAccount(app, user) {
  const memberId = user ? user.getString("member") : "";
  if (!memberId) return [];
  try {
    return app.findRecordById("members", memberId).getStringSlice("roles");
  } catch (_) {
    return [];
  }
}

/**
 * The one check for custom endpoints: a logged-in, approved account – with the given role tick
 * if `role` is set. Returns { auth, teamId, roles }; otherwise 403 with `message`.
 */
function requireRole(e, role, message) {
  const a = e.auth;
  const ok = a && a.collection().name === "users" && a.getString("status") === "approved";
  const roles = ok ? rolesOfAccount(e.app, a) : [];
  if (!ok || (role && roles.indexOf(role) < 0)) throw new ForbiddenError(message || "Bitte melde dich an.");
  return { auth: a, teamId: a.getString("team"), roles };
}

/** The team of the logged-in, approved coach (Trainer tick) – otherwise 403. */
function requireCoachTeam(e) {
  const { teamId } = requireRole(e, "coach", "Nur Trainer können den Einladungslink sehen oder ändern.");
  return e.app.findRecordById("teams", teamId);
}

/** Members with one of these ticks have rights – a self-registration can't claim them. */
const PRIVILEGED_ROLES = ["coach", "treasurer", "staff"];
const isPrivileged = (member) => member.getStringSlice("roles").some((r) => PRIVILEGED_ROLES.indexOf(r) >= 0);

function logEntry(app, data) {
  try {
    const col = app.findCollectionByNameOrId("audit_log");
    app.save(new Record(col, data));
  } catch (err) {
    console.error("audit log failed:", err);
  }
}

const SELF_COACH_MESSAGE = "Du kannst dir die Trainer-Rechte nicht selbst entziehen. Das muss ein anderer Trainer machen.";

/** A coach can't take away their own Trainer tick (would lock them out). */
function guardSelf(e, user, newRoles) {
  if (!e.auth || e.auth.id !== user.id) return;
  if (rolesOfAccount(e.app, user).indexOf("coach") >= 0 && (newRoles || []).indexOf("coach") < 0) {
    throw new BadRequestError(SELF_COACH_MESSAGE);
  }
}

module.exports = { teamByInvite, requireRole, requireCoachTeam, isPrivileged, logEntry, rolesOfAccount, guardSelf };
