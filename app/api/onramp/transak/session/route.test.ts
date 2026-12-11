import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { clearTransakTokenCache } from "@/lib/server/transak";
import { GET, POST } from "./route";

const originalEnv = process.env.NODE_ENV;
const originalFixtures = process.env.UI_FIXTURES;
const originalKey = process.env.TRANSAK_API_KEY;
const originalSecret = process.env.TRANSAK_API_SECRET;
const originalName = process.env.TRANSAK_ENV;

function restore(name: string, value: string | undefined) {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}

beforeEach(() => {
  delete process.env.TRANSAK_API_KEY;
  delete process.env.TRANSAK_API_SECRET;
  delete process.env.TRANSAK_ENV;
  delete process.env.UI_FIXTURES;
  process.env.NODE_ENV = "test";
});

afterEach(() => {
  restore("NODE_ENV", originalEnv);
  restore("UI_FIXTURES", originalFixtures);
  restore("TRANSAK_API_KEY", originalKey);
  restore("TRANSAK_API_SECRET", originalSecret);
  restore("TRANSAK_ENV", originalName);
});

function post(body: unknown, ip = "203.0.113.8") {
  return POST(
    new Request("http://localhost:3107/api/onramp/transak/session", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": ip,
      },
      body: JSON.stringify(body),
    }),
  );
}

test("GET /api/onramp/transak/session is disabled until Transak is configured", async () => {
  const res = await GET();
  assert.equal(res.status, 200);
  const body = (await res.json()) as { enabled: boolean };
  assert.equal(body.enabled, false);
});

test("POST rejects a bad party id or CC amount", async () => {
  const party = await post({ partyId: "not-a-party", ccAmount: 10 });
  assert.equal(party.status, 400);
  const amount = await post({ partyId: "alice::1220abcd1234ef", ccAmount: 0 });
  assert.equal(amount.status, 400);
  const invalid = await POST(
    new Request("http://localhost:3107/api/onramp/transak/session", {
      method: "POST",
      body: "not-json",
    }),
  );
  assert.equal(invalid.status, 400);
});

test("POST returns a local fixture URL without calling Transak", async () => {
  process.env.UI_FIXTURES = "1";
  const enabled = await GET();
  assert.equal(((await enabled.json()) as { enabled: boolean }).enabled, true);

  const res = await post({ partyId: "alice::1220abcd1234ef", ccAmount: 599 });
  assert.equal(res.status, 200);
  const body = (await res.json()) as { ok: boolean; widgetUrl: string };
  assert.equal(body.ok, true);
  assert.equal(body.widgetUrl, "http://localhost:3107/onramp-fixture");
  assert.equal(JSON.stringify(body).includes("secret"), false);

  process.env.NODE_ENV = "production";
  const blocked = await post({ partyId: "alice::1220abcd1234ef", ccAmount: 599 });
  assert.equal(blocked.status, 503);
});

test("POST uses the real Transak widget when keys are set, even with UI fixtures", async () => {
  process.env.UI_FIXTURES = "1";
  process.env.TRANSAK_ENV = "STAGING";
  process.env.TRANSAK_API_KEY = "key-123";
  process.env.TRANSAK_API_SECRET = "secret-value";
  process.env.NEXT_PUBLIC_APP_ORIGIN = "http://localhost:3000";
  clearTransakTokenCache();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL | Request) => {
    if (String(url).includes("/refresh-token")) {
      return Response.json({ data: { accessToken: "token-1", expiresAt: 1_900_000_000 } });
    }
    return Response.json({
      data: { widgetUrl: "https://global-stg.transak.com/?sessionId=live" },
    });
  }) as typeof fetch;
  try {
    const res = await post({ partyId: "alice::1220abcd1234ef", ccAmount: 10 });
    assert.equal(res.status, 200);
    const body = (await res.json()) as { widgetUrl: string };
    assert.equal(body.widgetUrl, "https://global-stg.transak.com/?sessionId=live");
  } finally {
    globalThis.fetch = originalFetch;
    clearTransakTokenCache();
  }
});

test("POST reports Transak as not configured when the secret is missing", async () => {
  const res = await post({ partyId: "alice::1220abcd1234ef", ccAmount: 12 });
  assert.equal(res.status, 503);
  const body = (await res.json()) as { ok: boolean; error: string; widgetUrl?: string };
  assert.equal(body.ok, false);
  assert.equal(body.widgetUrl, undefined);
  assert.match(body.error, /not configured/);
});
