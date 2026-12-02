import assert from "node:assert/strict";
import test from "node:test";
import {
  VALA_DEVNET_SESSION_KEY,
  clearValaDevnetSession,
} from "./vala-session";

test("clears the Vala Devnet login token before recreating PartyLayer", () => {
  const removed: string[] = [];

  clearValaDevnetSession({
    removeItem(key) {
      removed.push(key);
    },
  });

  assert.deepEqual(removed, [VALA_DEVNET_SESSION_KEY]);
});

test("wallet switching survives blocked browser storage", () => {
  assert.doesNotThrow(() => {
    clearValaDevnetSession({
      removeItem() {
        throw new Error("blocked");
      },
    });
  });
});
