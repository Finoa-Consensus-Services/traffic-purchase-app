import assert from "node:assert/strict";
import test from "node:test";
import {
  clampedDialogHeight,
  grownDialogTop,
  nextDialogTop,
  restingDialogTop,
} from "./disclosure-motion";

test("clampedDialogHeight caps tall dialogs to the viewport margins", () => {
  assert.equal(clampedDialogHeight(320, 800), 320);
  assert.equal(clampedDialogHeight(900, 640), 608);
  assert.equal(clampedDialogHeight(-10, 640), 0);
});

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

test("nextDialogTop keeps top steady with room, shifts up to fit, and re-centers when shrinking", () => {
  // Plenty of room below: top stays put while growing or shrinking.
  assert.equal(nextDialogTop(540, 440, 1400), 540);
  assert.equal(nextDialogTop(540, 390, 1400), 540);
  assert.equal(nextDialogTop(540, 320, 1400), 540);

  // Short viewport: eases up just enough to keep the bottom inside margin.
  assert.equal(nextDialogTop(160, 570, 640), 54);
  assert.equal(nextDialogTop(54, 738, 640), 16);

  // Shrinking after being pushed above center eases smoothly back to center.
  assert.equal(nextDialogTop(16, 570, 640), 35);
  assert.equal(nextDialogTop(35, 320, 640), 160);

  // Viewport shrinking pushes a pinned dialog back into bounds.
  assert.equal(nextDialogTop(234, 570, 600), 16);
  // Viewport growing re-centers a dialog that was previously pinned near the top.
  assert.equal(nextDialogTop(16, 570, 1000), 215);
});
