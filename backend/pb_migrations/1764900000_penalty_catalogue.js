/// <reference path="../pb_data/types.d.ts" />

/**
 * Fines catalogue with non-monetary fines (e.g. "Kuchen mitbringen"):
 *   penalty_types.kind  money | other
 *   penalties.amount    0 for non-monetary fines (no longer required)
 *   penalties.done_at   when a non-monetary fine was done (money fines are "paid" via a transaction)
 * Fines are now always given from the catalogue (enforced in the app).
 */
migrate(
  (app) => {
    const types = app.findCollectionByNameOrId("penalty_types");
    types.fields.add(new SelectField({ name: "kind", values: ["money", "other"], maxSelect: 1 }));
    app.save(types);
    for (const t of app.findAllRecords("penalty_types")) {
      t.set("kind", "money");
      app.save(t);
    }

    const penalties = app.findCollectionByNameOrId("penalties");
    penalties.fields.getByName("amount").required = false;
    penalties.fields.add(new DateField({ name: "done_at" }));
    app.save(penalties);
  },
  (app) => {
    const penalties = app.findCollectionByNameOrId("penalties");
    penalties.fields.removeByName("done_at");
    penalties.fields.getByName("amount").required = true;
    app.save(penalties);

    const types = app.findCollectionByNameOrId("penalty_types");
    types.fields.removeByName("kind");
    app.save(types);
  },
);
