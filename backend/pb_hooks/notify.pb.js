/// <reference path="../pb_data/types.d.ts" />

/**
 * Notifications by e-mail and push (texts and rules in lib/notify.js, sending in lib/notify-run.js):
 * - every 15 minutes: reminders for trainings and games somebody hasn't answered yet
 * - POST /api/lockerkeeper/reminders/run (superuser): the same right now, e.g. for testing
 * - a new fine: a message to the person right away
 * Each account switches them off in the profile (users.no_*_mails / no_*_push).
 *
 * Push devices (logged-in accounts):
 * - GET  /api/lockerkeeper/push/key          the server key the browser subscribes with
 * - POST /api/lockerkeeper/push/subscribe    { endpoint, keys: { p256dh, auth }, device } this device
 * - POST /api/lockerkeeper/push/unsubscribe  { endpoint }
 * - POST /api/lockerkeeper/push/test         a test message to all own devices
 */

cronAdd("lockerkeeper-vote-reminders", "*/15 * * * *", () => {
  try {
    require(`${__hooks}/lib/notify-run.js`).sendVoteReminders($app);
  } catch (err) {
    console.error("vote reminders failed:", err);
  }
});

routerAdd(
  "POST",
  "/api/lockerkeeper/reminders/run",
  (e) => e.json(200, { sent: require(`${__hooks}/lib/notify-run.js`).sendVoteReminders(e.app) }),
  $apis.requireSuperuserAuth(),
);

onRecordAfterCreateSuccess((e) => {
  try {
    require(`${__hooks}/lib/notify-run.js`).sendPenaltyNotice(e.app, e.record);
  } catch (err) {
    console.error("fine e-mail failed:", err);
  }
  e.next();
}, "penalties");

routerAdd(
  "GET",
  "/api/lockerkeeper/push/key",
  (e) => {
    try {
      return e.json(200, { publicKey: require(`${__hooks}/lib/notify-run.js`).vapidKeys(e.app).publicKey });
    } catch (err) {
      console.error("push key:", err);
      throw new ApiError(503, "Push-Benachrichtigungen sind auf dem Server gerade nicht verfügbar.");
    }
  },
  $apis.requireAuth("users"),
);

routerAdd(
  "POST",
  "/api/lockerkeeper/push/subscribe",
  (e) => {
    const body = e.requestInfo().body || {};
    const endpoint = String(body.endpoint || "");
    const keys = body.keys || {};
    // https only (the push services of Apple/Google/Mozilla); http on this machine for the tests
    const ok = /^https:\/\/[^\s/]+\/\S*$/.test(endpoint) || /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/\S*$/.test(endpoint);
    if (!ok || endpoint.length > 1000) throw new BadRequestError("Ungültige Push-Adresse.");
    if (!/^[A-Za-z0-9_-]{80,100}$/.test(String(keys.p256dh || "")) || !/^[A-Za-z0-9_-]{16,32}$/.test(String(keys.auth || ""))) {
      throw new BadRequestError("Ungültige Push-Schlüssel.");
    }
    // One entry per device: the same device (endpoint) later used by another account moves over.
    const found = e.app.findRecordsByFilter("push_subscriptions", "endpoint = {:ep}", "", 1, 0, { ep: endpoint });
    const rec = found.length ? found[0] : new Record(e.app.findCollectionByNameOrId("push_subscriptions"));
    rec.set("user", e.auth.id);
    rec.set("endpoint", endpoint);
    rec.set("p256dh", keys.p256dh);
    rec.set("auth", keys.auth);
    rec.set("device", String(body.device || "").slice(0, 200));
    e.app.save(rec);
    return e.json(200, { ok: true });
  },
  $apis.requireAuth("users"),
);

routerAdd(
  "POST",
  "/api/lockerkeeper/push/unsubscribe",
  (e) => {
    const endpoint = String((e.requestInfo().body || {}).endpoint || "");
    for (const rec of e.app.findRecordsByFilter("push_subscriptions", "endpoint = {:ep} && user = {:u}", "", 0, 0, { ep: endpoint, u: e.auth.id })) {
      e.app.delete(rec);
    }
    return e.json(200, { ok: true });
  },
  $apis.requireAuth("users"),
);

routerAdd(
  "POST",
  "/api/lockerkeeper/push/test",
  (e) => {
    const reached = require(`${__hooks}/lib/notify-run.js`).pushTo(e.app, e.auth.id, {
      title: "Kabinenwart",
      body: "Push-Benachrichtigungen funktionieren ✓",
      url: "/admin/profile",
      tag: "test",
    });
    return e.json(200, { reached });
  },
  $apis.requireAuth("users"),
);
