/// <reference path="../pb_data/types.d.ts" />

// Note: PocketBase runs every handler in its own JS runtime, so helper modules
// must be required inside the handler (top-level variables are not shared).

/**
 * GET /api/lockerkeeper/ical/{key}
 * Public calendar feed with the team's games and trainings (subscribe once on the phone).
 */
routerAdd("GET", "/api/lockerkeeper/ical/{key}", (e) => {
  return require(`${__hooks}/lib/ical.js`).serveCalendar(e, $app);
});
