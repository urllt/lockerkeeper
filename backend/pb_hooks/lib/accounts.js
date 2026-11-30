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

module.exports = { teamByInvite, requireCoachTeam, logEntry };
