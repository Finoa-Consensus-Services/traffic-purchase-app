import assert from "node:assert/strict";
import test from "node:test";
import { devnetBannerEnabled, testBannerNetwork } from "./devnet-banner";

test("the test network banner follows the deployment, hides on MainNet and TestNet preview", () => {
  assert.equal(devnetBannerEnabled({ APP_NETWORK: "devnet" }), true);
  assert.equal(testBannerNetwork({ APP_NETWORK: "devnet" }), "devnet");
  assert.equal(devnetBannerEnabled({ APP_NETWORK: "testnet" }), true);
  assert.equal(testBannerNetwork({ APP_NETWORK: "testnet" }), "testnet");
  assert.equal(devnetBannerEnabled({ APP_NETWORK: "mainnet" }), false);
  assert.equal(testBannerNetwork({ APP_NETWORK: "mainnet" }), null);
  assert.equal(
    devnetBannerEnabled({ NEXT_PUBLIC_APP_ORIGIN: "https://app-devnet.trafficpurchase.cc" }),
    true,
  );
  assert.equal(
    testBannerNetwork({ NEXT_PUBLIC_APP_ORIGIN: "https://app-testnet.trafficpurchase.cc" }),
    null,
  );
  assert.equal(
    testBannerNetwork(
      { APP_NETWORK: "devnet", NEXT_PUBLIC_APP_ORIGIN: "https://testnet-app.trafficpurchase.cc" },
      "testnet.trafficpurchase.cc",
    ),
    null,
  );
  assert.equal(
    testBannerNetwork({ NEXT_PUBLIC_APP_ORIGIN: "https://app.trafficpurchase.cc" }),
    null,
  );
  assert.equal(
    devnetBannerEnabled({
      APP_NETWORK: "mainnet",
      NEXT_PUBLIC_APP_ORIGIN: "https://app-devnet.trafficpurchase.cc",
    }),
    false,
  );
  assert.equal(devnetBannerEnabled({}), false);
});
