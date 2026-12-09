import assert from "node:assert/strict";
import test from "node:test";
import {
  canReadLedgerAccount,
  ledgerAccountBlockReason,
} from "./account-readiness";

const party = {
  partyId: "consolewallet-testtrafficapp::1220abc",
  disabled: false,
} as const;

test("an initialized or initializing party can still be read", () => {
  for (const status of ["initialized", "initializing", "allocated"] as const) {
    const account = { ...party, status };
    assert.equal(ledgerAccountBlockReason(account), null);
    assert.equal(canReadLedgerAccount(account), true);
  }
});

test("a party with no status is readable", () => {
  assert.equal(canReadLedgerAccount({ partyId: party.partyId }), true);
});

test("a removed or disabled party is not read", () => {
  assert.match(
    ledgerAccountBlockReason({ ...party, status: "removed" }) ?? "",
    /removed/,
  );
  assert.equal(
    canReadLedgerAccount({ ...party, status: "allocated", disabled: true }),
    false,
  );
  assert.equal(canReadLedgerAccount(null), false);
  assert.equal(canReadLedgerAccount({ partyId: "", status: "allocated" }), false);
});
