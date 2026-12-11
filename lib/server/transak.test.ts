import assert from "node:assert/strict";
import test from "node:test";
import {
  MAX_TOPUP_CC,
  createTokenStore,
  createWidgetSession,
  parsePartyId,
  parseTopUpCc,
  readClientIp,
  readTransakConfig,
} from "./transak";

const SECRET = "super-secret-value";
const KEY = "key-123";

function configuredEnv(extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  return {
    TRANSAK_ENV: "STAGING",
    TRANSAK_API_KEY: KEY,
    TRANSAK_API_SECRET: SECRET,
    NEXT_PUBLIC_APP_ORIGIN: "https://app-devnet.trafficpurchase.cc",
    ...extra,
  };
}

test("parsePartyId and parseTopUpCc accept a Canton party and a bounded CC amount", () => {
  assert.equal(parsePartyId("  alice::1220abcd1234ef  "), "alice::1220abcd1234ef");
  assert.equal(parsePartyId("not-a-party"), null);
  assert.equal(parsePartyId("alice::12"), null);
  assert.equal(parsePartyId("alice::1220 abcd"), null);
  assert.equal(parseTopUpCc(599), 599);
  assert.equal(parseTopUpCc("1.5"), 1.5);
  assert.equal(parseTopUpCc(0), null);
  assert.equal(parseTopUpCc(-1), null);
  assert.equal(parseTopUpCc(MAX_TOPUP_CC + 1), null);
  assert.equal(parseTopUpCc("nope"), null);
  assert.equal(readClientIp("203.0.113.8, 10.0.0.1"), "203.0.113.8");
  assert.equal(readClientIp("01.2.3.4"), null);
  assert.equal(readClientIp("999.0.0.1"), null);
  assert.equal(readClientIp("not-an-ip"), null);
});

test("readTransakConfig stays off without a secret and defaults to staging", () => {
  assert.equal(readTransakConfig({}), null);
  assert.equal(readTransakConfig({ TRANSAK_API_KEY: KEY, TRANSAK_API_SECRET: "" }), null);
  assert.equal(
    readTransakConfig({ TRANSAK_API_KEY: KEY, TRANSAK_API_SECRET: SECRET })?.env,
    "STAGING",
  );
  assert.equal(readTransakConfig({ ...configuredEnv(), TRANSAK_ENV: "nope" }), null);
});

test("createWidgetSession locks CC on Canton to the party and hides the secret", async () => {
  const store = createTokenStore();
  const calls: { url: string; headers: Record<string, string>; body: string }[] = [];
  const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
    const headers = Object.fromEntries(new Headers(init?.headers).entries());
    calls.push({ url: String(url), headers, body: String(init?.body ?? "") });
    if (String(url).includes("/refresh-token")) {
      return Response.json({
        data: { accessToken: "token-1", expiresAt: 1_700_000_000 },
      });
    }
    return Response.json({
      data: { widgetUrl: "https://global-stg.transak.com/?sessionId=abc" },
    });
  }) as typeof fetch;

  const now = 1_700_000_000_000 - 120_000;
  const session = await createWidgetSession(
    { partyId: "alice::1220abcd1234ef", ccAmount: 599.123, userIp: "203.0.113.8" },
    { env: configuredEnv(), fetch: fetchImpl, now: () => now, store },
  );

  assert.equal(session.widgetUrl, "https://global-stg.transak.com/?sessionId=abc");
  assert.equal(JSON.stringify(session).includes(SECRET), false);
  assert.equal(calls.length, 2);
  assert.match(calls[0].url, /^https:\/\/api-stg\.transak\.com\/partners\/api\/v2\/refresh-token$/);
  assert.equal(calls[0].headers["api-secret"], SECRET);
  assert.match(calls[1].url, /^https:\/\/api-gateway-stg\.transak\.com\/api\/v2\/auth\/session$/);
  assert.equal(calls[1].headers["api-secret"], undefined);
  assert.equal(calls[1].headers["access-token"], "token-1");
  assert.equal(calls[1].headers["x-user-ip"], "203.0.113.8");
  assert.equal(calls[1].body.includes(SECRET), false);

  const params = JSON.parse(calls[1].body).widgetParams as Record<string, unknown>;
  assert.equal(params.productsAvailed, "BUY");
  assert.equal(params.cryptoCurrencyCode, "CC");
  assert.equal(params.network, "canton");
  assert.equal(params.walletAddress, "alice::1220abcd1234ef");
  assert.equal(params.disableWalletAddressForm, true);
  assert.equal(params.defaultCryptoAmount, 599.123);
  assert.equal(params.referrerDomain, "https://app-devnet.trafficpurchase.cc");
  assert.equal(params.themeColor, "#2563eb");
  assert.equal(params.colorMode, "LIGHT");
  assert.equal(params.hideMenu, true);
  assert.equal(typeof params.partnerOrderId, "string");
  assert.equal("memo" in params, false);

  await createWidgetSession(
    { partyId: "alice::1220abcd1234ef", ccAmount: 10, userIp: "203.0.113.8" },
    { env: configuredEnv(), fetch: fetchImpl, now: () => now, store },
  );
  assert.equal(calls.length, 3);
  assert.match(calls[2].url, /auth\/session$/);

  await createWidgetSession(
    { partyId: "alice::1220abcd1234ef", ccAmount: 10, userIp: "203.0.113.8" },
    {
      env: configuredEnv(),
      fetch: fetchImpl,
      now: () => 1_700_000_000_000 - 30_000,
      store,
    },
  );
  assert.equal(calls.length, 5);
  assert.match(calls[3].url, /refresh-token$/);
});

test("token and widget failures do not echo the secret", async () => {
  const store = createTokenStore();
  const failingToken = (async () =>
    new Response(JSON.stringify({ error: SECRET }), { status: 500 })) as typeof fetch;
  await assert.rejects(
    () =>
      createWidgetSession(
        { partyId: "alice::1220abcd", ccAmount: 1, userIp: "203.0.113.8" },
        { env: configuredEnv(), fetch: failingToken, store },
      ),
    (error: unknown) => {
      assert.match(String(error), /Transak token request failed \(500\)/);
      assert.equal(String(error).includes(SECRET), false);
      return true;
    },
  );

  const evilWidget = (async (url: string | URL | Request) => {
    if (String(url).includes("/refresh-token")) {
      return Response.json({ data: { accessToken: "token-1", expiresAt: 1_900_000_000 } });
    }
    return Response.json({
      data: { widgetUrl: "https://evil.example/steal", secret: SECRET },
    });
  }) as typeof fetch;
  await assert.rejects(
    () =>
      createWidgetSession(
        { partyId: "alice::1220abcd", ccAmount: 1, userIp: "203.0.113.8" },
        { env: configuredEnv(), fetch: evilWidget, store: createTokenStore() },
      ),
    (error: unknown) => {
      assert.match(String(error), /unexpected widget URL/);
      assert.equal(String(error).includes(SECRET), false);
      return true;
    },
  );
});

test("production sessions use the production hosts", async () => {
  const calls: string[] = [];
  const fetchImpl = (async (url: string | URL | Request) => {
    calls.push(String(url));
    if (String(url).includes("/refresh-token")) {
      return Response.json({ data: { accessToken: "token-1", expiresAt: 1_900_000_000 } });
    }
    return Response.json({
      data: { widgetUrl: "https://global.transak.com/?sessionId=prod" },
    });
  }) as typeof fetch;
  const session = await createWidgetSession(
    { partyId: "alice::1220abcd", ccAmount: 12, userIp: "203.0.113.8" },
    {
      env: configuredEnv({ TRANSAK_ENV: "PRODUCTION" }),
      fetch: fetchImpl,
      store: createTokenStore(),
    },
  );
  assert.equal(session.widgetUrl, "https://global.transak.com/?sessionId=prod");
  assert.match(calls[0], /^https:\/\/api\.transak\.com\/partners\/api\/v2\/refresh-token$/);
  assert.match(calls[1], /^https:\/\/api-gateway\.transak\.com\/api\/v2\/auth\/session$/);
});
