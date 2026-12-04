/// <reference path="../pb_data/types.d.ts" />

/**
 * Game schedule import from handball.net (logic in lib/gameimport.js).
 * - every 6 hours for all teams with an import
 * - POST /api/lockerkeeper/import/run: right now, for the coach's team
 */

cronAdd("lockerkeeper-game-import", "17 */6 * * *", () => {
  const gi = require(`${__hooks}/lib/gameimport.js`);
  for (const rec of $app.findAllRecords("game_imports")) {
    try {
      gi.runImport($app, rec);
    } catch (err) {
      console.error("game import failed:", err);
    }
  }
});

routerAdd(
  "POST",
  "/api/lockerkeeper/import/run",
  (e) => {
    const acc = require(`${__hooks}/lib/accounts.js`);
    const gi = require(`${__hooks}/lib/gameimport.js`);
    const a = e.auth;
    if (!a || a.collection().name !== "users" || a.getString("status") !== "approved" || acc.rolesOfAccount(e.app, a).indexOf("coach") < 0) {
      throw new ForbiddenError("Nur Trainer können den Spielplan importieren.");
    }
    const found = e.app.findRecordsByFilter("game_imports", "team = {:t}", "", 1, 0, { t: a.getString("team") });
    if (!found.length) throw new BadRequestError("Bitte zuerst den Link zur Mannschaft auf handball.net speichern.");
    const result = gi.runImport(e.app, found[0]);
    if (result.error) throw new BadRequestError(result.error);
    return e.json(200, result);
  },
  $apis.requireAuth("users"),
);

// The link must point to a team on handball.net (checked before saving, same wording as in the app).
onRecordCreate((e) => {
  require(`${__hooks}/lib/gameimport.js`).checkSettings(e.record);
  e.next();
}, "game_imports");
onRecordUpdate((e) => {
  require(`${__hooks}/lib/gameimport.js`).checkSettings(e.record);
  e.next();
}, "game_imports");
