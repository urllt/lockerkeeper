/// <reference path="../pb_data/types.d.ts" />

/**
 * - events.default_answer ("" | "yes" | "no"): members without an own answer count as
 *   "yes" (opt-out) or "no" (opt-in) – empty = everybody answers themselves.
 * - teams.default_answer_training: preset of default_answer for new trainings in the form.
 * - Absences are visible to everybody in the team (logged in); editing stays with the person and the Trainer.
 */
migrate(
  (app) => {
    const events = app.findCollectionByNameOrId("events");
    events.fields.add(new SelectField({ name: "default_answer", values: ["yes", "no"], maxSelect: 1 }));
    app.save(events);

    const teams = app.findCollectionByNameOrId("teams");
    teams.fields.add(new SelectField({ name: "default_answer_training", values: ["yes", "no"], maxSelect: 1 }));
    app.save(teams);

    const OK = `@request.auth.id != "" && @request.auth.collectionName = "users" && @request.auth.status = "approved"`;
    const absences = app.findCollectionByNameOrId("absences");
    absences.listRule = `${OK} && @request.auth.team = team`;
    absences.viewRule = `${OK} && @request.auth.team = team`;
    app.save(absences);
  },
  (app) => {
    const events = app.findCollectionByNameOrId("events");
    events.fields.removeByName("default_answer");
    app.save(events);
    const teams = app.findCollectionByNameOrId("teams");
    teams.fields.removeByName("default_answer_training");
    app.save(teams);
  }
);
