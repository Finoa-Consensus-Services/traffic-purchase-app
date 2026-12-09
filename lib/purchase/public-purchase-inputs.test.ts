import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { resetRegistryAuthCacheForTests } from "@/lib/server/registry-auth";
import {
  loadPublicPurchaseInputs,
  resetPublicPurchaseInputsCacheForTests,
} from "./public-purchase-inputs";

const originalFetch = globalThis.fetch;
const originalRegistry = process.env.TRANSFER_REGISTRY_BASE_URL;
const originalScan = process.env.SCAN_BASE_URL;

beforeEach(() => {
  resetPublicPurchaseInputsCacheForTests();
  resetRegistryAuthCacheForTests();
  process.env.TRANSFER_REGISTRY_BASE_URL = "https://scan.example";
  process.env.SCAN_BASE_URL = "https://scan.example/api/scan";
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  resetPublicPurchaseInputsCacheForTests();
  resetRegistryAuthCacheForTests();
  if (originalRegistry === undefined) delete process.env.TRANSFER_REGISTRY_BASE_URL;
  else process.env.TRANSFER_REGISTRY_BASE_URL = originalRegistry;
  if (originalScan === undefined) delete process.env.SCAN_BASE_URL;
  else process.env.SCAN_BASE_URL = originalScan;
});

test("loadPublicPurchaseInputs caches results until reset", async () => {
  let fetchCount = 0;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    fetchCount += 1;
    const url = String(input);
    if (url.includes("/v0/migrations/last")) {
      return new Response(JSON.stringify({ migration_id: 3 }), { status: 200 });
    }
    return new Response(
      JSON.stringify({
        choiceContext: {
          disclosedContracts: [
            {
              templateId: "pkg:Splice.AmuletRules:AmuletRules",
              debugPayload: {
                dso: "DSO::1220cached",
                configSchedule: {
                  initialValue: {
                    decentralizedSynchronizer: {
                      activeSynchronizer: "global-domain::1220cached",
                      fees: { extraTrafficPrice: "60", minTopupAmount: "200000" },
                    },
                  },
                  futureValues: [],
                },
              },
            },
          ],
        },
      }),
      { status: 200 },
    );
  }) as typeof fetch;

  const first = await loadPublicPurchaseInputs();
  assert.deepEqual(first, {
    dsoPartyId: "DSO::1220cached",
    synchronizerId: "global-domain::1220cached",
    migrationId: 3,
  });
  assert.equal(fetchCount, 2);

  const cached = await loadPublicPurchaseInputs();
  assert.deepEqual(cached, first);
  assert.equal(fetchCount, 2);

  resetPublicPurchaseInputsCacheForTests();
  await loadPublicPurchaseInputs();
  assert.equal(fetchCount, 4);
});
