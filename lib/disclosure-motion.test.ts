import assert from "node:assert/strict";
import test from "node:test";
import { grownDialogTop, restingDialogTop } from "./disclosure-motion";

test("a growing dialog keeps its top edge until the bottom would leave the viewport", () => {
  assert.equal(grownDialogTop(200, 400, 1000), 200);
  assert.equal(grownDialogTop(200, 900, 1000), 84);
  assert.equal(grownDialogTop(40, 980, 1000), 16);
  assert.equal(grownDialogTop(200, 2000, 1000), 16);
});

test("a collapsed dialog returns to the vertical center", () => {
  assert.equal(restingDialogTop(200, 800), 300);
  assert.equal(restingDialogTop(900, 800), 16);
});
