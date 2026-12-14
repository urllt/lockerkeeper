/**
 * PocketBase-specific glue for the change log (see audit.pb.js). The text itself is
 * produced by the pure ./audit.js.
 */

const { describe } = require("./audit.js");
const { accountName, logEntry, rolesOfAccount } = require("./accounts.js");

/** Plain object with the record's field values. */
function snapshot(record) {
  const out = {};
  for (const field of record.collection().fields) {
    const name = field.getName();
    const type = field.type();
    if (type === "password" || field.getHidden()) continue;
    if (type === "relation" || type === "select" || type === "file") {
      const multi = typeof field.isMultiple === "function" && field.isMultiple();
      out[name] = multi ? record.getStringSlice(name) : record.getString(name);
    } else if (type === "bool") {
      out[name] = record.getBool(name);
    } else if (type === "number") {
      out[name] = record.getFloat(name);
    } else if (type === "json") {
      out[name] = record.getString(name);
    } else {
      out[name] = record.getString(name);
    }
  }
  return out;
}

/** Who is doing the request (staff account or the dashboard superuser). */
function actorInfo(e) {
  const auth = e.auth;
  if (!auth) return { id: "", name: "Unbekannt", role: "" };
  if (auth.collection().name === "_superusers") {
    // Without the e-mail address: the whole team reads the log.
    return { id: "", name: "Administrator", role: "admin" };
  }
  const roles = rolesOfAccount(e.app, auth);
  return {
    id: auth.id,
    name: accountName(auth),
    role: roles.indexOf("coach") >= 0 ? "coach" : roles.indexOf("treasurer") >= 0 ? "treasurer" : "player",
  };
}

function nameResolver(app) {
  const cache = {};
  return (collection, id) => {
    if (!id) return "";
    const key = collection + "/" + id;
    if (cache[key] === undefined) {
      try {
        const r = app.findRecordById(collection, id);
        cache[key] = r.getString("name") || r.getString("title") || id;
      } catch (_) {
        cache[key] = "(gelöscht)";
      }
    }
    return cache[key];
  };
}

/** Builds the log entry; returns null if nothing worth logging changed. */
function prepare(e, action, before, after) {
  const collection = e.record.collection().name;
  if (collection === "teams" && action === "delete") return null; // the team's log is deleted with it
  const kindOf = (typeId) => {
    try {
      return e.app.findRecordById("duty_types", typeId).getString("kind");
    } catch (_) {
      return "";
    }
  };
  const result = describe({ collection, action, before, after, nameOf: nameResolver(e.app), kindOf });
  if (!result) return null;
  const values = after || before || {};
  const team = collection === "teams" ? e.record.id : values.team;
  if (!team) return null;
  return { collection, action, team, recordId: e.record.id, actor: actorInfo(e), result };
}

function save(e, prepared) {
  if (!prepared) return;
  // Somebody deleting their own account: the login is already gone, so the entry can't point to
  // it any more – the name stays in actor_name.
  const selfDeleted = prepared.collection === "users" && prepared.action === "delete" && prepared.actor.id === prepared.recordId;
  logEntry(e.app, {
    team: prepared.team,
    actor: selfDeleted ? "" : prepared.actor.id,
    actor_name: prepared.actor.name,
    actor_role: prepared.actor.role,
    action: prepared.action,
    collection: prepared.collection,
    record_id: prepared.recordId,
    summary: prepared.result.summary,
    changes: prepared.result.changes,
  });
}

function write(e, action, before, after) {
  save(e, prepare(e, action, before, after));
}

module.exports = { snapshot, actorInfo, prepare, save, write };
