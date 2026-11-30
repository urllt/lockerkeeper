/// <reference path="../pb_data/types.d.ts" />

/**
 * Simpler member roles: every member has exactly one role
 *   player   – takes part in the duties
 *   inactive – injured / paused; shown faded, doesn't count for open duties
 *   staff    – coach or support staff
 * This replaces the custom team roles (captain, goalkeeper, …), the `active` flag and
 * the manual sort order. Lists are sorted by role group, then alphabetically.
 */
migrate(
  (app) => {
    const members = app.findCollectionByNameOrId("members");
    members.fields.add(
      new SelectField({ name: "role", values: ["player", "inactive", "staff"], maxSelect: 1 }),
    );
    app.save(members);

    // Carry over the old data: inactive members, and coach/support roles → staff.
    const staffRoleIds = {};
    try {
      for (const r of app.findAllRecords("team_roles")) {
        if (/trainer|betreuer|kassenwart/i.test(r.getString("name"))) staffRoleIds[r.id] = true;
      }
    } catch (_) {
      // no custom roles
    }
    for (const m of app.findAllRecords("members")) {
      let role = "player";
      if (!m.getBool("active")) role = "inactive";
      else if (m.getStringSlice("roles").some((id) => staffRoleIds[id])) role = "staff";
      m.set("role", role);
      app.save(m);
    }

    members.fields.removeByName("roles");
    members.fields.removeByName("active");
    members.fields.removeByName("sort");
    app.save(members);

    try {
      app.delete(app.findCollectionByNameOrId("team_roles"));
    } catch (_) {
      // already gone
    }
  },
  (app) => {
    const members = app.findCollectionByNameOrId("members");
    members.fields.add(new BoolField({ name: "active" }));
    members.fields.add(new NumberField({ name: "sort", onlyInt: true }));
    app.save(members);
    for (const m of app.findAllRecords("members")) {
      m.set("active", m.getString("role") !== "inactive");
      app.save(m);
    }
    members.fields.removeByName("role");
    app.save(members);
  },
);
