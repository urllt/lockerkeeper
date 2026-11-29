/// <reference path="../pb_data/types.d.ts" />

/**
 * Creates a first team with the two default duties, so a fresh install only needs
 * a staff account (created in the dashboard) to get going. Rename it in the app.
 */
migrate(
  (app) => {
    const teams = app.findCollectionByNameOrId("teams");
    const team = new Record(teams, { name: "Mein Handballteam" });
    team.set("public_key", $security.randomStringWithAlphabet(16, "abcdefghijkmnpqrstuvwxyz23456789"));
    app.save(team);

    const dutyTypes = app.findCollectionByNameOrId("duty_types");
    const defaults = [
      { name: "Trikots waschen", icon: "👕", sort: 1 },
      { name: "Leibchen waschen", icon: "🎽", sort: 2 },
    ];
    for (const d of defaults) {
      app.save(new Record(dutyTypes, { ...d, team: team.id }));
    }
  },
  (app) => {
    const teams = app.findRecordsByFilter("teams", "name = 'Mein Handballteam'", "", 1, 0);
    for (const t of teams) app.delete(t);
  },
);
