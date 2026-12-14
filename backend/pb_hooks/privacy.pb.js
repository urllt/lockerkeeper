/// <reference path="../pb_data/types.d.ts" />

/**
 * Field-level privacy (see lib/privacy.js): short names on the public team link, health details
 * of absences only for the person, Trainer and Betreuer, and no searching for hidden values.
 */

// ---- Responses: list, view, expanded relations ---------------------------------------------------
onRecordEnrich((e) => {
  if (!e.requestInfo.auth) {
    const { shortName } = require(`${__hooks}/lib/names.js`);
    const field = e.record.collection().name === "members" ? "name" : "checked_by";
    if (e.record.getString(field)) e.record.set(field, shortName(e.record.getString(field)));
  }
  e.next();
}, "members", "duty_checks");

onRecordEnrich((e) => {
  const auth = e.requestInfo.auth;
  if (auth && auth.collection().name === "users" && auth.getString("member") !== e.record.getString("member")) {
    const acc = require(`${__hooks}/lib/accounts.js`);
    const privacy = require(`${__hooks}/lib/privacy.js`);
    const roles = acc.rolesOfAccount(e.app, auth);
    if (!roles.some((r) => privacy.HEALTH_ROLES.indexOf(r) >= 0)) {
      const shown = privacy.redactAbsence(e.record.getString("kind"));
      e.record.set("kind", shown.kind);
      e.record.set("note", shown.note);
    }
  }
  e.next();
}, "absences");

// ---- Requests: filters and sorting -----------------------------------------------------------------
routerUse((e) => {
  const path = e.request.url.path;
  const isSuperuser = e.auth && e.auth.collection().name === "_superusers";
  if (isSuperuser) return e.next();

  // The app doesn't use realtime; a subscription filter would be a way around the checks below.
  if (path === "/api/realtime" && e.request.method === "POST") {
    throw new ForbiddenError("Nicht erlaubt.");
  }

  const m = /^\/api\/collections\/([^/]+)\/records(\/[^/]+)?$/.exec(path);
  if (m && e.request.method === "GET") {
    const privacy = require(`${__hooks}/lib/privacy.js`);
    const acc = require(`${__hooks}/lib/accounts.js`);
    let collection = m[1];
    try {
      collection = e.app.findCollectionByNameOrId(m[1]).name; // the API also accepts the id
    } catch (_) {}
    const q = e.request.url.query();
    const roles = e.auth ? acc.rolesOfAccount(e.app, e.auth) : [];
    const problem = privacy.queryProblem({
      collection,
      filter: q.get("filter"),
      sort: q.get("sort"),
      isPublic: !e.auth,
      mayReadHealth: roles.some((r) => privacy.HEALTH_ROLES.indexOf(r) >= 0),
      mayReadAccounts: roles.indexOf("coach") >= 0,
    });
    if (problem) throw new BadRequestError(problem);
  }
  return e.next();
});
