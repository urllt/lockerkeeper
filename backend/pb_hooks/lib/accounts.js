/** Helpers for the account endpoints (see accounts.pb.js). */

function teamByInvite(app, key) {
  if (!key || key.length < 16) throw new NotFoundError("Dieser Einladungslink ist ungültig oder abgelaufen.");
  try {
    return app.findFirstRecordByData("teams", "invite_key", key);
  } catch (_) {
    throw new NotFoundError("Dieser Einladungslink ist ungültig oder abgelaufen.");
  }
}

/** The team of the logged-in, approved coach – otherwise 403. */
function requireCoachTeam(e) {
  const a = e.auth;
  if (!a || a.collection().name !== "users" || a.getString("status") !== "approved" || a.getString("role") !== "coach") {
    throw new ForbiddenError("Nur Trainer können den Einladungslink sehen oder ändern.");
  }
  return e.app.findRecordById("teams", a.getString("team"));
}

function logEntry(app, data) {
  try {
    const col = app.findCollectionByNameOrId("audit_log");
    app.save(new Record(col, data));
  } catch (err) {
    console.error("audit log failed:", err);
  }
}

/** Login permission from the member roles: Trainer → coach, Kassenwart → treasurer, else player. */
function permissionFromRoles(roles) {
  const list = roles || [];
  if (list.indexOf("coach") >= 0) return "coach";
  if (list.indexOf("treasurer") >= 0) return "treasurer";
  return "player";
}

function permissionForMember(app, memberId) {
  if (!memberId) return "player";
  try {
    return permissionFromRoles(app.findRecordById("members", memberId).getStringSlice("roles"));
  } catch (_) {
    return "player";
  }
}

/** A coach can't take away their own coach rights (would lock them out). */
function guardSelf(e, user, newPermission) {
  if (e.auth && e.auth.id === user.id && user.getString("role") === "coach" && newPermission !== "coach") {
    throw new BadRequestError(
      "Du kannst dir die Trainer-Rechte nicht selbst entziehen. Das muss ein anderer Trainer machen.",
    );
  }
}

module.exports = { teamByInvite, requireCoachTeam, logEntry, permissionFromRoles, permissionForMember, guardSelf };
