import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { resetPublicPurchaseInputsCacheForTests } from "@/lib/purchase/public-purchase-inputs";
import { RESERVED_TRAFFIC_PURCHASE_RECEIVER_PARTY_ID } from "@/lib/purchase/traffic-receiver";
import { resetRegistryAuthCacheForTests } from "@/lib/server/registry-auth";
import { POST } from "./route";

const originalFetch = globalThis.fetch;
const envKeys = [
  "TRANSFER_REGISTRY_BASE_URL",
  "SCAN_TRANSFER_FACTORY_BASE_URL",
  "SCAN_TRANSFER_FACTORY_PATH",
  "TRAFFIC_PURCHASE_RECEIVER_PARTY_ID",
  "NETWORK_INFO_URL",
  "REGISTRY_BEARER_TOKEN",
  "REGISTRY_REQUIRE_AUTH",
  "KEYCLOAK_TOKEN_URL",
] as const;

const savedEnv = new Map<string, string | undefined>();

beforeEach(() => {
  resetPublicPurchaseInputsCacheForTests();
  resetRegistryAuthCacheForTests();
  for (const key of envKeys) {
    savedEnv.set(key, process.env[key]);
    delete process.env[key];
  }
  process.env.TRANSFER_REGISTRY_BASE_URL = "https://scan.example";
  process.env.NETWORK_INFO_URL = "https://info.example/info";
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  resetPublicPurchaseInputsCacheForTests();
  resetRegistryAuthCacheForTests();
  for (const key of envKeys) {
    const prev = savedEnv.get(key);
    if (prev === undefined) delete process.env[key];
    else process.env[key] = prev;
  }
});

function jsonRequest(body: unknown) {
  return new Request("http://localhost/api/purchase/transfer-context", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function mockPublicRegistry() {
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("info.example")) {
      return new Response(JSON.stringify({ sv: { migration_id: 5 } }), { status: 200 });
    }
    return new Response(
      JSON.stringify({
        factoryId: "00factory-cid",
        transferKind: "self",
        choiceContext: {
          choiceContextData: { values: { openMiningRound: "cid-round" } },
          disclosedContracts: [
            {
              templateId: "pkg:Splice.AmuletRules:AmuletRules",
              contractId: "cid-rules",
              createdEventBlob: "blob-rules",
              synchronizerId: "global-domain::1220",
              debugPayload: {
                dso: "DSO::1220",
                configSchedule: {
                  initialValue: {
                    decentralizedSynchronizer: {
                      activeSynchronizer: "global-domain::1220",
                      fees: { extraTrafficPrice: "60", minTopupAmount: "200000" },
                    },
                  },
                  futureValues: [],
                },
              },
            },
            {
              templateId:
                "pkg:Splice.ExternalPartyConfigState:ExternalPartyConfigState",
              contractId: "cid-external-config",
              createdEventBlob: "blob-external-config",
              synchronizerId: "global-domain::1220",
              debugPayload: {
                amuletPrice: "0.0738",
                trafficPrice: "60",
                minTrafficTopupAmount: "200000",
                targetArchiveAfter: "2026-12-01T10:00:00Z",
              },
            },
          ],
        },
      }),
      { status: 200 },
    );
  }) as typeof fetch;
}

test("POST /api/purchase/transfer-context validates JSON and required fields", async () => {
  const badJson = await POST(
    new Request("http://localhost/api/purchase/transfer-context", {
      method: "POST",
      body: "not-json",
    }),
  );
  assert.equal(badJson.status, 400);

  const missing = await POST(
    jsonRequest({ senderPartyId: "alice::1", receiverPartyId: "rx::1", memberId: "PAR::m", ccAmount: 0 }),
  );
  assert.equal(missing.status, 400);

  const oversizedParty = await POST(
    jsonRequest({
      senderPartyId: "a".repeat(513),
      receiverPartyId: RESERVED_TRAFFIC_PURCHASE_RECEIVER_PARTY_ID,
      memberId: "PAR::m",
      ccAmount: 100,
      trafficAmountBytes: 200_000,
    }),
  );
  assert.equal(oversizedParty.status, 400);

  const tooManyHoldings = await POST(
    jsonRequest({
      senderPartyId: "alice::1220",
      receiverPartyId: RESERVED_TRAFFIC_PURCHASE_RECEIVER_PARTY_ID,
      memberId: "PAR::m",
      ccAmount: 100,
      trafficAmountBytes: 200_000,
      inputHoldingCids: Array.from({ length: 51 }, (_, i) => `cid-${i}`),
    }),
  );
  assert.equal(tooManyHoldings.status, 400);
});

test("POST /api/purchase/transfer-context normalizes memberId, filters holding cids, and builds memo", async () => {
  mockPublicRegistry();
  const res = await POST(
    jsonRequest({
      senderPartyId: "alice::1220",
      receiverPartyId: RESERVED_TRAFFIC_PURCHASE_RECEIVER_PARTY_ID,
      memberId: "1220bare",
      synchronizerId: "global-domain::1220",
      ccAmount: "157.89",
      trafficAmountBytes: 200_000,
      inputHoldingCids: ["cid-1", "", 42, "cid-2"],
    }),
  );
  assert.equal(res.status, 200);
  const body = (await res.json()) as {
    ok: boolean;
    memo: string;
    migrationId: number;
    choiceArguments: { transfer: { inputHoldingCids: string[]; amount: string } };
  };
  assert.equal(body.ok, true);
  assert.equal(body.migrationId, 5);
  assert.equal(
    body.memo,
    "splice/memo:member-id=PAR::1220bare&synchronizer-id=global-domain::1220&migration-id=5&forfeit-validator-reward-coupon=true",
  );
  assert.deepEqual(body.choiceArguments.transfer.inputHoldingCids, ["cid-1", "cid-2"]);
  assert.equal(body.choiceArguments.transfer.amount, "162.6016260163");
});

test("POST /api/purchase/transfer-context rejects unconfigured receiverPartyId with 400", async () => {
  let calledFetch = false;
  globalThis.fetch = (async () => {
    calledFetch = true;
    return new Response("unexpected", { status: 500 });
  }) as typeof fetch;

  const rejected = await POST(
    jsonRequest({
      senderPartyId: "alice::1220",
      receiverPartyId: "attacker::1220deadbeef",
      memberId: "PAR::m",
      synchronizerId: "global-domain::1220",
      ccAmount: 100,
      trafficAmountBytes: 200_000,
    }),
  );
  assert.equal(rejected.status, 400);
  assert.equal(calledFetch, false);
  const rejectedBody = (await rejected.json()) as { ok: boolean; error: string };
  assert.equal(rejectedBody.ok, false);
  assert.match(rejectedBody.error, /configured traffic-purchase receiver/);

  process.env.TRAFFIC_PURCHASE_RECEIVER_PARTY_ID = "custom-receiver::1220";
  mockPublicRegistry();
  const allowedOverride = await POST(
    jsonRequest({
      senderPartyId: "alice::1220",
      receiverPartyId: "custom-receiver::1220",
      memberId: "PAR::m",
      synchronizerId: "global-domain::1220",
      ccAmount: 100,
      trafficAmountBytes: 200_000,
    }),
  );
  assert.equal(allowedOverride.status, 200);
});

test("POST /api/purchase/transfer-context returns 400 on synchronizer mismatch", async () => {
  mockPublicRegistry();
  const res = await POST(
    jsonRequest({
      senderPartyId: "alice::1220",
      receiverPartyId: RESERVED_TRAFFIC_PURCHASE_RECEIVER_PARTY_ID,
      memberId: "PAR::m",
      synchronizerId: "global-domain::wrong",
      ccAmount: 100,
      trafficAmountBytes: 200_000,
    }),
  );
  assert.equal(res.status, 400);
  const body = (await res.json()) as { ok: boolean; error: string };
  assert.equal(body.ok, false);
  assert.match(body.error, /not global-domain::wrong/);
});
