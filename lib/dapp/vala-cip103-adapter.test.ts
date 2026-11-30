import assert from "node:assert/strict";
import test from "node:test";
import { failedValaConnectionReason } from "@/lib/dapp/vala-connection";

test("Vala connection failures keep the wallet reason", () => {
  assert.equal(
    failedValaConnectionReason({
      isConnected: false,
      isNetworkConnected: false,
      reason: "Devnet is unavailable",
    }),
    "Devnet is unavailable",
  );
  assert.equal(
    failedValaConnectionReason({ isConnected: false }),
    "Vala reported that the wallet session is not connected. Try again to sign in.",
  );
  assert.equal(failedValaConnectionReason({ isConnected: true }), null);
});
