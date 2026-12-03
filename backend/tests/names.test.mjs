import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { shortName } = require("../pb_hooks/lib/names.js");

test("public names: first name + initial of the last name", () => {
  assert.equal(shortName("Max Mustermann"), "Max M.");
  assert.equal(shortName("Anna-Lena von berg"), "Anna-Lena B.");
  assert.equal(shortName("  Samu  "), "Samu");
  assert.equal(shortName(""), "");
});
