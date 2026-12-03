/// <reference path="../pb_data/types.d.ts" />

/**
 * - events.default_yes: everybody counts as "yes" until they answer otherwise (opt-out).
 * - teams.default_yes_training: new trainings get default_yes pre-ticked in the form.
 * - Absences are visible to everybody in the team (logged in); editing stays with the person and the Trainer.
 */
migrate(
  (app) => {
    const events = app.findCollectionByNameOrId("events");
    events.fields.add(new BoolField({ name: "default_yes" }));
    app.save(events);

    const teams = app.findCollectionByNameOrId("teams");
    teams.fields.add(new BoolField({ name: "default_yes_training" }));
    app.save(teams);

    const OK = `@request.auth.id != "" && @request.auth.collectionName = "users" && @request.auth.status = "approved"`;
    const absences = app.findCollectionByNameOrId("absences");
    absences.listRule = `${OK} && @request.auth.team = team`;
    absences.viewRule = `${OK} && @request.auth.team = team`;
    app.save(absences);
  },
  (app) => {
    const events = app.findCollectionByNameOrId("events");
    events.fields.removeByName("default_yes");
    app.save(events);
    const teams = app.findCollectionByNameOrId("teams");
    teams.fields.removeByName("default_yes_training");
    app.save(teams);
  }
);
