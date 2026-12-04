/// <reference path="../pb_data/types.d.ts" />

/**
 * Kind of a duty:
 *   ""/"rotation"  everybody in turn, round by round (ticks = done) – as before
 *   "list"         a "Merkliste": only the people on it are shown, e.g. "Bier offen" = who still
 *                  owes a crate. An entry is a duty_check in round 1; crossing it off deletes it.
 */
migrate((app) => {
  const types = app.findCollectionByNameOrId("duty_types");
  types.fields.add(new SelectField({ name: "kind", values: ["rotation", "list"], maxSelect: 1 }));
  app.save(types);
});
