/// <reference path="../pb_data/types.d.ts" />

/**
 * contributions.public – the contribution (e.g. "Weihnachtsfeier") is shown read-only in the
 * public team view (secret team link, no login): who still has to pay and who has paid.
 * Off by default; nothing else of the team fund becomes public.
 */
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId("contributions");
    col.fields.add(new BoolField({ name: "public" }));
    app.save(col);
  },
  (app) => {
    const col = app.findCollectionByNameOrId("contributions");
    col.fields.removeByName("public");
    app.save(col);
  },
);
