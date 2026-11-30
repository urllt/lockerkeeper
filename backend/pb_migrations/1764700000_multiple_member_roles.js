/// <reference path="../pb_data/types.d.ts" />

/**
 * Members can have several roles at once (any combination):
 *   player, inactive, coach, staff (support staff), treasurer
 * Replaces the single `role` field. "staff" members keep their role, which now
 * means support staff ("Betreuer:in"); coaches can be adjusted in the settings.
 */
migrate(
  (app) => {
    const members = app.findCollectionByNameOrId("members");
    members.fields.add(
      new SelectField({
        name: "roles",
        values: ["player", "inactive", "coach", "staff", "treasurer"],
        maxSelect: 5,
      }),
    );
    app.save(members);

    for (const m of app.findAllRecords("members")) {
      const role = m.getString("role");
      m.set("roles", role ? [role] : ["player"]);
      app.save(m);
    }

    members.fields.removeByName("role");
    app.save(members);
  },
  (app) => {
    const members = app.findCollectionByNameOrId("members");
    members.fields.add(new SelectField({ name: "role", values: ["player", "inactive", "staff"], maxSelect: 1 }));
    app.save(members);
    for (const m of app.findAllRecords("members")) {
      const roles = m.getStringSlice("roles");
      const role = roles.indexOf("inactive") >= 0 ? "inactive" : roles.indexOf("player") >= 0 ? "player" : "staff";
      m.set("role", role);
      app.save(m);
    }
    members.fields.removeByName("roles");
    app.save(members);
  },
);
