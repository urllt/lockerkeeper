/// <reference path="../pb_data/types.d.ts" />

/**
 * teams.public_fund – the public team view (secret team link, no login) gets a tab "Kasse"
 * with all open contributions and fines: who still has to pay what, and the contribution list
 * (who has paid). Off by default; balance, bookings and who booked them stay private.
 */
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId("teams");
    col.fields.add(new BoolField({ name: "public_fund" }));
    app.save(col);
  },
  (app) => {
    const col = app.findCollectionByNameOrId("teams");
    col.fields.removeByName("public_fund");
    app.save(col);
  },
);
