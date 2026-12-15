/**
 * One account, several teams (see migration 1767300000_memberships.js). A membership links an
 * account to a team; users.team / users.member point to the one the account works in right now.
 * These helpers keep both in step – used by the hooks in memberships.pb.js and accounts.pb.js.
 */

/** Membership of an account in a team, or null. */
function find(app, userId, teamId) {
  const found = app.findRecordsByFilter("memberships", "user = {:u} && team = {:t}", "", 1, 0, { u: userId, t: teamId });
  return found.length ? found[0] : null;
}

/** Creates (or updates) the membership of an account in a team. */
function upsert(app, user, teamId, data) {
  let m = find(app, user.id, teamId);
  if (!m) {
    m = new Record(app.findCollectionByNameOrId("memberships"));
    m.set("user", user.id);
    m.set("team", teamId);
    m.set("status", "pending");
  }
  for (const k of Object.keys(data || {})) m.set(k, data[k]);
  m.set("name", user.getString("name"));
  m.set("email", user.getString("email"));
  app.save(m);
  return m;
}

/**
 * After a membership changed: the account follows it if it's the active team – or if the account
 * has no active team yet (first approval). Saves the account only if something changed.
 */
function syncUser(app, membership) {
  let user;
  try {
    user = app.findRecordById("users", membership.getString("user"));
  } catch (_) {
    return; // account is being deleted
  }
  const team = membership.getString("team");
  const approved = membership.getString("status") === "approved";
  let changed = false;
  const set = (field, value) => {
    if (user.getString(field) !== value) {
      user.set(field, value);
      changed = true;
    }
  };
  if (approved && user.getString("status") !== "approved") {
    set("status", "approved");
    set("team", team);
  }
  if (approved && !user.getString("team")) set("team", team);
  if (user.getString("team") === team) set("member", membership.getString("member"));
  if (changed) app.save(user);
}

/**
 * After leaving a team (membership deleted): if it was the active team, the account moves to
 * another approved team (or none). A registration that was never approved is removed entirely.
 */
function afterLeave(app, membership) {
  let user;
  try {
    user = app.findRecordById("users", membership.getString("user"));
  } catch (_) {
    return;
  }
  const rest = app.findRecordsByFilter("memberships", "user = {:u}", "created", 0, 0, { u: user.id });
  if (!rest.length && user.getString("status") === "pending") {
    app.delete(user);
    return;
  }
  if (user.getString("team") !== membership.getString("team")) return;
  const next = rest.find((m) => m.getString("status") === "approved");
  user.set("team", next ? next.getString("team") : "");
  user.set("member", next ? next.getString("member") : "");
  app.save(user);
}

/** All teams of an account for "Meine Teams" (active team first, then by name). */
function teamsOf(app, user) {
  const out = [];
  for (const m of app.findRecordsByFilter("memberships", "user = {:u}", "", 0, 0, { u: user.id })) {
    let name = "";
    try {
      name = app.findRecordById("teams", m.getString("team")).getString("name");
    } catch (_) {}
    out.push({ id: m.id, team: m.getString("team"), name, status: m.getString("status"), active: m.getString("team") === user.getString("team") });
  }
  return out.sort((a, b) => (b.active ? 1 : 0) - (a.active ? 1 : 0) || a.name.localeCompare(b.name));
}

const memberName = (app, id) => {
  try {
    return app.findRecordById("members", id).getString("name");
  } catch (_) {
    return "";
  }
};

/** Is a member of the team already linked to a login? */
const memberTaken = (app, memberId) => app.findRecordsByFilter("memberships", "member = {:m}", "", 1, 0, { m: memberId }).length > 0;

module.exports = { find, upsert, syncUser, afterLeave, teamsOf, memberTaken, memberName };
