/**
 * PocketBase-specific glue for the change log (see audit.pb.js). The text itself is
 * produced by the pure ./audit.js.
 */

const { describe } = require("./audit.js");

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
    return { id: "", name: `Administrator (${auth.getString("email")})`, role: "admin" };
  }
  const { rolesOfAccount } = require("./accounts.js");
  const roles = rolesOfAccount(e.app, auth);
  return {
    id: auth.id,
    name: auth.getString("name") || auth.getString("email"),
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
  const result = describe({ collection, action, before, after, nameOf: nameResolver(e.app) });
  if (!result) return null;
  const values = after || before || {};
  const team = collection === "teams" ? e.record.id : values.team;
  if (!team) return null;
  // Confidential bookings: the log entry is only visible to treasurers, too.
  const isPrivate = !!((before && before.private) || (after && after.private));
  return { collection, action, team, recordId: e.record.id, actor: actorInfo(e), result, isPrivate };
}

function save(e, prepared) {
  if (!prepared) return;
  try {
    const col = e.app.findCollectionByNameOrId("audit_log");
    const entry = new Record(col, {
      team: prepared.team,
      actor: prepared.actor.id,
      actor_name: prepared.actor.name,
      actor_role: prepared.actor.role,
      action: prepared.action,
      collection: prepared.collection,
      record_id: prepared.recordId,
      summary: prepared.result.summary,
      changes: prepared.result.changes,
      private: !!prepared.isPrivate,
    });
    e.app.save(entry);
  } catch (err) {
    // Never fail the user's request because of the log.
    console.error("audit log failed:", err);
  }
}

function write(e, action, before, after) {
  save(e, prepare(e, action, before, after));
}

module.exports = { snapshot, actorInfo, prepare, save, write };
