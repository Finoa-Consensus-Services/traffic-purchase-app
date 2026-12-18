import assert from "node:assert/strict";
import test from "node:test";
import { testnetTermsOnly } from "./staging-instance";

test("testnetTermsOnly serves full MainNet Terms on MainNet and TestNet preview hosts", () => {
  assert.equal(testnetTermsOnly({ APP_NETWORK: "mainnet" }), false);
  assert.equal(testnetTermsOnly({ APP_NETWORK: "devnet" }), true);
  assert.equal(
    testnetTermsOnly({ NEXT_PUBLIC_APP_ORIGIN: "https://testnet.trafficpurchase.cc" }),
    false,
  );
  assert.equal(
    testnetTermsOnly({
      APP_NETWORK: "devnet",
      NEXT_PUBLIC_APP_ORIGIN: "https://testnet-app.trafficpurchase.cc",
    }),
    false,
  );
  assert.equal(
    testnetTermsOnly({ APP_NETWORK: "devnet" }, "testnet.trafficpurchase.cc"),
    false,
  );
  assert.equal(
    testnetTermsOnly({ APP_NETWORK: "devnet" }, "devnet.trafficpurchase.cc"),
    true,
  );
  assert.equal(
    testnetTermsOnly({ NEXT_PUBLIC_APP_ORIGIN: "https://trafficpurchase.cc" }),
    false,
  );
  assert.equal(testnetTermsOnly({}), true);
});