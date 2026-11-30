/// <reference path="../pb_data/types.d.ts" />

/** Free-text description for catalogue entries, e.g. what exactly a non-monetary fine means. */
migrate(
  (app) => {
    const types = app.findCollectionByNameOrId("penalty_types");
    types.fields.add(new TextField({ name: "description", max: 500 }));
    app.save(types);
  },
  (app) => {
    const types = app.findCollectionByNameOrId("penalty_types");
    types.fields.removeByName("description");
    app.save(types);
  },
);
