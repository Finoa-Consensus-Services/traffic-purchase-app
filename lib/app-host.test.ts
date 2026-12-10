import assert from "node:assert/strict";
import test from "node:test";
import { isAppHost, purchaseAppHref } from "./app-host";

test("app hosts are the purchase page and do not bounce /buy back to /", () => {
  assert.equal(isAppHost("app-devnet.trafficpurchase.cc"), true);
  assert.equal(isAppHost("App-Testnet.trafficpurchase.cc:443"), true);
  assert.equal(isAppHost("devnet.trafficpurchase.cc"), false);
  assert.equal(purchaseAppHref("app-testnet.trafficpurchase.cc"), "/");
});

test("marketing hosts open the matching app root", () => {
  assert.equal(purchaseAppHref("devnet.trafficpurchase.cc"), "https://app-devnet.trafficpurchase.cc/");
  assert.equal(
    purchaseAppHref("testnet.trafficpurchase.cc, app-testnet.trafficpurchase.cc"),
    "https://app-testnet.trafficpurchase.cc/",
  );
  assert.equal(purchaseAppHref("app-devnet.trafficpurchase.cc"), "/");
  assert.equal(purchaseAppHref("localhost:3107"), "/buy");
});
