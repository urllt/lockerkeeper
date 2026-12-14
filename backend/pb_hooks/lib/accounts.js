/** Helpers for the custom endpoints: who is asking, team lookups, change log entries. */

function teamByInvite(app, key) {
  if (!key || key.length < 16) throw new NotFoundError("Dieser Einladungslink ist ungültig oder abgelaufen.");
  try {
    return app.findFirstRecordByData("teams", "invite_key", key);
  } catch (_) {
    throw new NotFoundError("Dieser Einladungslink ist ungültig oder abgelaufen.");
  }
}

/** Team of a public team link (team code) – otherwise 404. */
function teamByPublicKey(app, key) {
  if (!key) throw new NotFoundError("Unbekanntes Team.");
  try {
    return app.findFirstRecordByData("teams", "public_key", key);
  } catch (_) {
    throw new NotFoundError("Unbekanntes Team.");
  }
}

/** A record of the given team – otherwise 404 with `message` (also for other teams' records). */
function findInTeam(app, collection, id, teamId, message) {
  let rec;
  try {
    rec = app.findRecordById(collection, String(id || ""));
  } catch (_) {
    throw new NotFoundError(message);
  }
  if (rec.getString("team") !== teamId) throw new NotFoundError(message);
  return rec;
}

/** Name of a login for the change log: the profile name, else the e-mail address. */
/**
 * Who did something ("abgehakt von", change log …) – the whole team reads it, so never a full
 * e-mail address: the name, else the part before the "@"; changes in the dashboard: "Administrator".
 */
const accountName = (user) => {
  if (user.collection().name === "_superusers") return "Administrator";
  return user.getString("name") || user.getString("email").split("@")[0];
};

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

/** Writes a change log entry – never fails the request because of the log. */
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

module.exports = { teamByInvite, teamByPublicKey, findInTeam, accountName, requireRole, requireCoachTeam, isPrivileged, logEntry, rolesOfAccount, guardSelf };
