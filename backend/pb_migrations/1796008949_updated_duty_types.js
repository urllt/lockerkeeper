/// <reference path="../pb_data/types.d.ts" />
migrate((app) => {
  const collection = app.findCollectionByNameOrId("pbc_1277342955")

  // update collection data
  unmarshal({
    "createRule": "@request.auth.member.roles ?= \"coach\""
  }, collection)

  return app.save(collection)
}, (app) => {
  const collection = app.findCollectionByNameOrId("pbc_1277342955")

  // update collection data
  unmarshal({
    "createRule": "@request.auth.id != \"\" && @request.auth.collectionName = \"users\" && @request.auth.status = \"approved\" && @request.auth.member.roles ?= \"coach\" && @request.body.team = @request.auth.team"
  }, collection)

  return app.save(collection)
})
