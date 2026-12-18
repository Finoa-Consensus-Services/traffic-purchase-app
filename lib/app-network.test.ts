import assert from "node:assert/strict";
import test from "node:test";
import {
  appHomeHref,
  appHomeHrefForDeployment,
  appNetworkCaip2,
  appNetworkFromEnv,
  appNetworkLabel,
  displayNetworkFromEnv,
  reviewFinalityNotice,
} from "./app-network";

test("appNetworkFromEnv follows explicit APP_NETWORK then public origin", () => {
  assert.equal(appNetworkFromEnv({ APP_NETWORK: "mainnet" }), "mainnet");
  assert.equal(appNetworkFromEnv({ APP_NETWORK: "testnet" }), "testnet");
  assert.equal(appNetworkFromEnv({ APP_NETWORK: "devnet" }), "devnet");
  assert.equal(
    appNetworkFromEnv({
      APP_NETWORK: "mainnet",
      NEXT_PUBLIC_APP_ORIGIN: "https://app-devnet.trafficpurchase.cc",
    }),
    "mainnet",
  );
  assert.equal(
    appNetworkFromEnv({ NEXT_PUBLIC_APP_ORIGIN: "https://app.trafficpurchase.cc" }),
    "mainnet",
  );
  assert.equal(
    appNetworkFromEnv({ NEXT_PUBLIC_APP_ORIGIN: "https://trafficpurchase.cc" }),
    "mainnet",
  );
  assert.equal(
    appNetworkFromEnv({ NEXT_PUBLIC_APP_ORIGIN: "https://app-testnet.trafficpurchase.cc" }),
    "devnet",
  );
  assert.equal(
    appNetworkFromEnv({ NEXT_PUBLIC_APP_ORIGIN: "https://app-devnet.trafficpurchase.cc" }),
    "devnet",
  );
  assert.equal(appNetworkFromEnv({}), "devnet");
});

test("network metadata helpers map mainnet, testnet, and devnet consistently", () => {
  assert.equal(appNetworkLabel("mainnet"), "Canton MainNet");
  assert.equal(appNetworkLabel("testnet"), "Canton TestNet");
  assert.equal(appNetworkLabel("devnet"), "Canton DevNet");

  assert.equal(appNetworkCaip2("mainnet"), "canton:da-mainnet");
  assert.equal(appNetworkCaip2("testnet"), "canton:da-testnet");
  assert.equal(appNetworkCaip2("devnet"), "canton:da-devnet");

  assert.equal(appHomeHref("mainnet"), "https://trafficpurchase.cc/");
  assert.equal(appHomeHref("testnet"), "https://testnet.trafficpurchase.cc/");
  assert.equal(appHomeHref("devnet"), "https://devnet.trafficpurchase.cc/");
});

test("MainNet finality notice states real CC is spent and has no test/no-value wording", () => {
  const mainnet = reviewFinalityNotice("mainnet");
  assert.match(mainnet, /real Canton Coin \(CC\)/);
  assert.match(mainnet, /Canton MainNet/);
  assert.match(mainnet, /final/);
  assert.match(mainnet, /cannot be refunded or reassigned/);
  assert.doesNotMatch(mainnet, /no value|testing only/i);

  const devnet = reviewFinalityNotice("devnet");
  assert.match(devnet, /cannot be refunded or reassigned/);
  assert.doesNotMatch(devnet, /real Canton Coin/);
});

test("TestNet preview hosts display MainNet copy while keeping wallet network on DevNet", () => {
  const testnetEnv = {
    APP_NETWORK: "devnet",
    NEXT_PUBLIC_APP_ORIGIN: "https://testnet-app.trafficpurchase.cc",
  };
  assert.equal(appNetworkFromEnv(testnetEnv), "devnet");
  assert.equal(displayNetworkFromEnv(testnetEnv, "app-testnet.trafficpurchase.cc"), "mainnet");
  assert.equal(
    appHomeHrefForDeployment("mainnet", testnetEnv, "app-testnet.trafficpurchase.cc"),
    "https://testnet.trafficpurchase.cc/",
  );
  assert.equal(
    displayNetworkFromEnv({ APP_NETWORK: "devnet" }, "app-devnet.trafficpurchase.cc"),
    "devnet",
  );
  assert.equal(
    appHomeHrefForDeployment("devnet", { APP_NETWORK: "devnet" }, "app-devnet.trafficpurchase.cc"),
    "https://devnet.trafficpurchase.cc/",
  );
});
