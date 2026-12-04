/// <reference path="../pb_data/types.d.ts" />

/**
 * The treasurer may now manage the duty columns too (add, rename, sort, delete),
 * not only the rounds. Everything else about duties stays as before.
 */
migrate(
  (app) => {
    const OK = `@request.auth.id != "" && @request.auth.collectionName = "users" && @request.auth.status = "approved"`;
    const IS_STAFF = `(@request.auth.member.roles ~ "coach" || @request.auth.member.roles ~ "treasurer")`;
    const staff = `(${OK} && @request.auth.team = team && ${IS_STAFF})`;
    const c = app.findCollectionByNameOrId("duty_types");
    c.createRule = `${OK} && ${IS_STAFF} && @request.body.team = @request.auth.team`;
    c.updateRule = `${staff} && (@request.body.team:isset = false || @request.body.team = @request.auth.team)`;
    c.deleteRule = staff;
    app.save(c);
  }
);
