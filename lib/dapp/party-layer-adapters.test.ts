import assert from "node:assert/strict";
import test from "node:test";
import { buildPartyLayerAdditionalAdapters } from "./party-layer-adapters";

test("PartyLayer overrides Loop but keeps Vala registry-managed", () => {
  const walletIds = buildPartyLayerAdditionalAdapters().map((adapter) =>
    String(adapter.walletId),
  );

  assert.deepEqual(walletIds, ["loop"]);
  assert.equal(walletIds.includes("vala"), false);
});
