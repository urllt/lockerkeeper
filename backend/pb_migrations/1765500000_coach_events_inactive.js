/// <reference path="../pb_data/types.d.ts" />

/**
 * - Events can only be created / changed / deleted by the coach (Trainer tick).
 * - Existing inactive members get "no" (reason "Inaktiv") for all upcoming events.
 * - events.location holds place and/or address in one line (up to 300 characters).
 */
migrate(
  (app) => {
    const OK = `@request.auth.id != "" && @request.auth.collectionName = "users" && @request.auth.status = "approved"`;
    const coach = `(${OK} && @request.auth.team = team && @request.auth.member.roles ~ "coach")`;
    const events = app.findCollectionByNameOrId("events");
    events.createRule = `${OK} && @request.auth.member.roles ~ "coach" && @request.body.team = @request.auth.team`;
    events.updateRule = `${coach} && (@request.body.team:isset = false || @request.body.team = @request.auth.team)`;
    events.deleteRule = coach;
    const location = events.fields.getByName("location");
    location.max = 300;
    app.save(events);

    const now = new Date().toISOString().replace("T", " ");
    const set = (col, eventId, memberId, data) => {
      const found = app.findRecordsByFilter(col, "event = {:e} && member = {:m}", "", 1, 0, { e: eventId, m: memberId });
      const rec = found.length ? found[0] : new Record(app.findCollectionByNameOrId(col));
      for (const k of Object.keys(data)) rec.set(k, data[k]);
      rec.set("event", eventId);
      rec.set("member", memberId);
      app.save(rec);
    };
    for (const m of app.findRecordsByFilter("members", "roles ~ 'inactive'", "", 0, 0)) {
      const teamId = m.getString("team");
      for (const ev of app.findRecordsByFilter("events", "team = {:t} && start > {:now}", "", 0, 0, { t: teamId, now })) {
        set("attendance", ev.id, m.id, { team: teamId, status: "no", answered_by: "automatisch (inaktiv)" });
        set("attendance_reasons", ev.id, m.id, { team: teamId, reason: "Inaktiv" });
      }
    }
  },
  () => {},
);
