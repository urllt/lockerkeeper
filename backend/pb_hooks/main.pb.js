/// <reference path="../pb_data/types.d.ts" />

// Note: PocketBase runs every handler in its own JS runtime, so helper modules
// must be required inside the handler (top-level variables are not shared).

/**
 * POST /api/team-duty/rotation
 * Body: { from?: string, to?: string, duty_types?: string[], kinds?: string[], dry_run?: boolean }
 * `kinds` limits which events get duties (e.g. ["game"]); default: all events.
 * Fills all unassigned duties of the staff member's team between `from` (default: now)
 * and `to` (default: +90 days) using the fair rotation in lib/rotation.js.
 */
routerAdd(
  "POST",
  "/api/team-duty/rotation",
  (e) => {
    const { planRotation } = require(`${__hooks}/lib/rotation.js`);
    const teamId = e.auth.getString("team");
    if (!teamId) throw new ForbiddenError("Dein Account ist keinem Team zugeordnet.");

    const body = e.requestInfo().body || {};
    const from = body.from ? new Date(body.from) : new Date();
    const to = body.to ? new Date(body.to) : new Date(from.getTime() + 90 * 24 * 3600 * 1000);
    if (isNaN(from.getTime()) || isNaN(to.getTime()) || to < from) {
      throw new BadRequestError("Ungültiger Zeitraum.");
    }

    const all = (collection, sort) =>
      $app.findRecordsByFilter(collection, "team = {:team}", sort, 0, 0, { team: teamId });

    const dutyTypes = all("duty_types", "sort");
    const allowedTypes = dutyTypes.map((t) => t.id);
    const dutyTypeIds = Array.isArray(body.duty_types) && body.duty_types.length > 0
      ? body.duty_types.filter((id) => allowedTypes.indexOf(id) !== -1)
      : allowedTypes;

    const members = all("members", "name").map((m) => ({
      id: m.id,
      name: m.getString("name"),
      active: m.getBool("active"),
    }));
    const kinds = Array.isArray(body.kinds) && body.kinds.length > 0 ? body.kinds : null;
    const events = all("events", "start").map((ev) => ({
      id: ev.id,
      start: ev.getString("start"),
      kind: ev.getString("kind"),
    }));
    const duties = all("duties", "").map((d) => ({
      event: d.getString("event"),
      duty_type: d.getString("duty_type"),
      member: d.getString("member"),
    }));

    const targetEventIds = events
      .filter((ev) => {
        const t = new Date(ev.start.replace(" ", "T"));
        return t >= from && t <= to && (!kinds || kinds.indexOf(ev.kind) !== -1);
      })
      .map((ev) => ev.id);

    const planned = planRotation({ members, events, duties, targetEventIds, dutyTypeIds });

    if (!body.dry_run && planned.length > 0) {
      $app.runInTransaction((txApp) => {
        const collection = txApp.findCollectionByNameOrId("duties");
        for (const p of planned) {
          txApp.save(new Record(collection, { ...p, team: teamId, status: "planned" }));
        }
      });
    }

    return e.json(200, { created: body.dry_run ? 0 : planned.length, planned });
  },
  $apis.requireAuth("users"),
);

/**
 * GET /api/team-duty/ical/{key}?member={memberId}
 * Public calendar feed (subscribe once in the phone calendar).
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
  if (!key) throw new NotFoundError("Unbekanntes Team.");

  const all = (collection, sort) =>
    $app.findRecordsByFilter(collection, "team = {:team}", sort, 0, 0, { team: team.id });

  // Last 30 days and everything in the future.
  const since = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString().replace("T", " ");
  const events = $app
    .findRecordsByFilter("events", "team = {:team} && start >= {:since}", "start", 0, 0, { team: team.id, since })
    .map((ev) => ({
      id: ev.id,
      title: ev.getString("title"),
      start: ev.getString("start"),
      location: ev.getString("location"),
    }));

  const calendar = buildCalendar({
    team: { id: team.id, name: team.getString("name") },
    events,
    duties: all("duties", "").map((d) => ({
      id: d.id,
      event: d.getString("event"),
      duty_type: d.getString("duty_type"),
      member: d.getString("member"),
    })),
    dutyTypes: all("duty_types", "sort").map((t) => ({ id: t.id, name: t.getString("name"), icon: t.getString("icon") })),
    members: all("members", "name").map((m) => ({ id: m.id, name: m.getString("name") })),
    memberId: e.request.url.query().get("member") || undefined,
  });

  e.response.header().set("Content-Type", "text/calendar; charset=utf-8");
  e.response.header().set("Content-Disposition", 'inline; filename="team-duty.ics"');
  return e.string(200, calendar);
});
