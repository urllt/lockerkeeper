/// <reference path="../pb_data/types.d.ts" />

// Note: PocketBase runs every handler in its own JS runtime, so helper modules
// must be required inside the handler (top-level variables are not shared).

/**
 * GET /api/team-duty/ical/{key}
 * Public calendar feed with the team's games and trainings (subscribe once on the phone).
 */
routerAdd("GET", "/api/team-duty/ical/{key}", (e) => {
  const { buildCalendar } = require(`${__hooks}/lib/ical.js`);
  const key = e.request.pathValue("key");
  let team;
  try {
    team = $app.findFirstRecordByData("teams", "public_key", key);
  } catch (_) {
    throw new NotFoundError("Unbekanntes Team.");
  }

  // Last 30 days and everything in the future.
  const since = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString().replace("T", " ");
  const events = $app
    .findRecordsByFilter("events", "team = {:team} && start >= {:since}", "start", 0, 0, { team: team.id, since })
    .map((ev) => ({
      id: ev.id,
      title: ev.getString("title"),
      start: ev.getString("start"),
      location: ev.getString("location"),
      address: ev.getString("address"),
      kind: ev.getString("kind"),
      home: ev.getBool("home"),
      meet: ev.getString("meet"),
      end: ev.getString("end"),
      deadline: ev.getString("deadline"),
      notes: ev.getString("notes"),
    }));

  const calendar = buildCalendar({ team: { id: team.id, name: team.getString("name") }, events });

  e.response.header().set("Content-Type", "text/calendar; charset=utf-8");
  e.response.header().set("Content-Disposition", 'inline; filename="team-termine.ics"');
  return e.string(200, calendar);
});
