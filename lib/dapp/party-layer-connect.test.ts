import assert from "node:assert/strict";
import test from "node:test";
import {
  partyLayerConnectInFlight,
  shouldResetPartyLayerClientOnDisconnect,
  trackPartyLayerConnect,
} from "@/lib/dapp/party-layer-connect";

test("a disconnect during Console connect does not reset the PartyLayer client", async () => {
  assert.equal(shouldResetPartyLayerClientOnDisconnect(), true);
  let release: () => void = () => {};
  const pending = trackPartyLayerConnect(
    () =>
      new Promise<string>((resolve) => {
        release = () => resolve("connected");
      }),
  );

  assert.equal(partyLayerConnectInFlight(), true);
  assert.equal(shouldResetPartyLayerClientOnDisconnect(), false);
  release();
  assert.equal(await pending, "connected");
  assert.equal(partyLayerConnectInFlight(), false);
  assert.equal(shouldResetPartyLayerClientOnDisconnect(), true);
});
