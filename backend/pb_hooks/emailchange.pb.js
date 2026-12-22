/// <reference path="../pb_data/types.d.ts" />

/**
 * Change the own e-mail address (profile → "E-Mail-Adresse"):
 *   POST /api/lockerkeeper/email-change/request  { email }  → code to the new address
 *   POST /api/lockerkeeper/email-change/confirm  { code }   → new address; answers with a fresh
 *                                                           session (like a login)
 * Logic in lib/emailchange.js (handlers run in separate runtimes – require inside).
 */
routerAdd(
  "POST",
  "/api/lockerkeeper/email-change/request",
  (e) => {
    const body = e.requestInfo().body || {};
    const user = e.app.findRecordById("users", e.auth.id);
    const email = require(`${__hooks}/lib/emailchange.js`).request(e.app, user, body.email);
    return e.json(200, { ok: true, email });
  },
  $apis.requireAuth("users"),
);

routerAdd(
  "POST",
  "/api/lockerkeeper/email-change/confirm",
  (e) => {
    const body = e.requestInfo().body || {};
    const user = e.app.findRecordById("users", e.auth.id);
    const result = require(`${__hooks}/lib/emailchange.js`).confirm(e.app, user, body.code);
    return $apis.recordAuthResponse(e, result.record, "email-change");
  },
  $apis.requireAuth("users"),
);
