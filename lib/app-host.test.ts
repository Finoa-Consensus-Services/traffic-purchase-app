import assert from "node:assert/strict";
import test from "node:test";
import { isAppHost, isTestnetPreviewHost, purchaseAppHref } from "./app-host";

test("app hosts are the purchase page and do not bounce /buy back to /", () => {
  assert.equal(isAppHost("app.trafficpurchase.cc"), true);
  assert.equal(isAppHost("app-devnet.trafficpurchase.cc"), true);
  assert.equal(isAppHost("App-Testnet.trafficpurchase.cc:443"), true);
  assert.equal(isAppHost("trafficpurchase.cc"), false);
  assert.equal(isAppHost("devnet.trafficpurchase.cc"), false);
  assert.equal(purchaseAppHref("app.trafficpurchase.cc"), "/");
  assert.equal(purchaseAppHref("app-testnet.trafficpurchase.cc"), "/");
});

test("marketing hosts open the matching app root", () => {
  assert.equal(purchaseAppHref("trafficpurchase.cc"), "https://app.trafficpurchase.cc/");
  assert.equal(purchaseAppHref("devnet.trafficpurchase.cc"), "https://app-devnet.trafficpurchase.cc/");
  assert.equal(
    purchaseAppHref("testnet.trafficpurchase.cc, app-testnet.trafficpurchase.cc"),
    "https://app-testnet.trafficpurchase.cc/",
  );
  assert.equal(purchaseAppHref("app-devnet.trafficpurchase.cc"), "/");
  assert.equal(purchaseAppHref("localhost:3107"), "/buy");
});

test("isTestnetPreviewHost matches only TestNet staging hosts and origins", () => {
  assert.equal(isTestnetPreviewHost("testnet.trafficpurchase.cc"), true);
  assert.equal(isTestnetPreviewHost("app-testnet.trafficpurchase.cc"), true);
  assert.equal(isTestnetPreviewHost("https://testnet-app.trafficpurchase.cc/"), true);
  assert.equal(isTestnetPreviewHost("https://testnet.trafficpurchase.cc/terms"), true);
  assert.equal(isTestnetPreviewHost("devnet.trafficpurchase.cc"), false);
  assert.equal(isTestnetPreviewHost("app-devnet.trafficpurchase.cc"), false);
  assert.equal(isTestnetPreviewHost("trafficpurchase.cc"), false);
  assert.equal(isTestnetPreviewHost("localhost:3107"), false);
  assert.equal(isTestnetPreviewHost(null), false);
});
