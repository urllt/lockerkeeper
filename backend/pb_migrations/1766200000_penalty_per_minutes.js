/// <reference path="../pb_data/types.d.ts" />

/**
 * Fines by minutes late, e.g. "5 € per started 5 minutes":
 *   penalty_types.per_minutes – 0 = fixed amount; otherwise `amount` is per started block of this many minutes
 *   penalties.minutes         – minutes late the fine was calculated from (0 = fixed amount)
 */
migrate(
  (app) => {
    const types = app.findCollectionByNameOrId("penalty_types");
    types.fields.add(new NumberField({ name: "per_minutes", min: 0, max: 240, onlyInt: true }));
    app.save(types);
    const penalties = app.findCollectionByNameOrId("penalties");
    penalties.fields.add(new NumberField({ name: "minutes", min: 0, max: 1440, onlyInt: true }));
    app.save(penalties);
  },
  (app) => {
    const types = app.findCollectionByNameOrId("penalty_types");
    types.fields.removeByName("per_minutes");
    app.save(types);
    const penalties = app.findCollectionByNameOrId("penalties");
    penalties.fields.removeByName("minutes");
    app.save(penalties);
  },
);
