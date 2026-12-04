/// <reference path="../pb_data/types.d.ts" />

/**
 * teams.public_ledger – TEMPORARY: the public team view (secret team link, no login) also shows
 * the balance and all bookings, as long as not everybody can log in yet. Only together with
 * public_fund. Switch it off in Einstellungen once the own domain is set up and everybody has
 * an account (then this field and the "ledger" part of public.pb.js can be removed again).
 */
migrate((app) => {
  const col = app.findCollectionByNameOrId("teams");
  col.fields.add(new BoolField({ name: "public_ledger" }));
  app.save(col);
});
