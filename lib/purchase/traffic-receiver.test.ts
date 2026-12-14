import assert from "node:assert/strict";
import test from "node:test";
import {
  pickTrafficReceiverPartyId,
  probeTrafficPurchaseReceiver,
  RESERVED_TRAFFIC_PURCHASE_RECEIVER_PARTY_ID,
} from "./traffic-receiver";

test("pickTrafficReceiverPartyId and probe use the reserved splice receiver when unset", () => {
  const previous = process.env.TRAFFIC_PURCHASE_RECEIVER_PARTY_ID;
  delete process.env.TRAFFIC_PURCHASE_RECEIVER_PARTY_ID;
  try {
    assert.equal(pickTrafficReceiverPartyId(), RESERVED_TRAFFIC_PURCHASE_RECEIVER_PARTY_ID);
    const probe = probeTrafficPurchaseReceiver();
    assert.equal(probe.status, "configured");
    assert.equal(probe.partyId, RESERVED_TRAFFIC_PURCHASE_RECEIVER_PARTY_ID);
    assert.equal(probe.source, "reserved");
  } finally {
    if (previous === undefined) {
      delete process.env.TRAFFIC_PURCHASE_RECEIVER_PARTY_ID;
    } else {
      process.env.TRAFFIC_PURCHASE_RECEIVER_PARTY_ID = previous;
    }
  }
});

test("pickTrafficReceiverPartyId and probe read TRAFFIC_PURCHASE_RECEIVER_PARTY_ID", () => {
  const previous = process.env.TRAFFIC_PURCHASE_RECEIVER_PARTY_ID;
  process.env.TRAFFIC_PURCHASE_RECEIVER_PARTY_ID = "splice_traffic-manager::1220abcd";
  try {
    assert.equal(pickTrafficReceiverPartyId(), "splice_traffic-manager::1220abcd");
    const probe = probeTrafficPurchaseReceiver();
    assert.equal(probe.status, "configured");
    assert.equal(probe.partyId, "splice_traffic-manager::1220abcd");
    assert.equal(probe.source, "env");
  } finally {
    if (previous === undefined) {
      delete process.env.TRAFFIC_PURCHASE_RECEIVER_PARTY_ID;
    } else {
      process.env.TRAFFIC_PURCHASE_RECEIVER_PARTY_ID = previous;
    }
  }
});
