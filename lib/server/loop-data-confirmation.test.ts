import assert from "node:assert/strict";
import test from "node:test";
import {
  findLoopDataPurchaseUpdateId,
  lighthouseApiKey,
  loopDataBaseUrl,
  type LegacyLoopDataPurchase,
  type LoopDataPurchase,
} from "@/lib/server/loop-data-confirmation";

const updateId =
  "12201dfe7a8ee46330cd355818379864691f93bab3ca6e3957d410863b0ea8bb147f";

const expected: LoopDataPurchase = {
  senderPartyId: "lunar::1220sender",
  receiverPartyId: "splice_traffic-manager::1220receiver",
  amount: "158.4200242911",
  memo: "splice/memo:member-id=PAR::FCS-3::1220member&synchronizer-id=global-domain::1220",
  inputHoldingCids: ["00holding"],
  submittedAfter: "2026-11-26T16:57:00.000Z",
};

const listResponse = {
  transactions: [
    {
      update_id: updateId,
      record_time: "2026-11-26T16:57:59.000Z",
      choice: "TransferFactory_Transfer",
    },
  ],
};

const details = {
  events: {
    [`${updateId}:0`]: {
      acting_parties: [expected.senderPartyId],
      choice: "TransferFactory_Transfer",
      choice_argument: {
        transfer: {
          sender: expected.senderPartyId,
          receiver: expected.receiverPartyId,
          amount: expected.amount,
          inputHoldingCids: expected.inputHoldingCids,
          meta: { values: { memo: expected.memo } },
        },
      },
    },
  },
};

test("Loop Data confirmation returns only an exact reviewed transfer", async () => {
  const calls: string[] = [];
  const fetcher = (async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    return new Response(
      JSON.stringify(url.includes("/api/transactions/") ? details : listResponse),
      { status: 200 },
    );
  }) as typeof fetch;

  const found = await findLoopDataPurchaseUpdateId(expected, {
    baseUrl: "https://data.example",
    apiKey: null,
    fetch: fetcher,
  });

  assert.equal(found, updateId);
  assert.equal(calls.length, 2);
});

test("Loop Data confirmation accepts a wallet that spent a different input coin", async () => {
  const fetcher = (async (input: RequestInfo | URL) =>
    new Response(
      JSON.stringify(
        String(input).includes("/api/transactions/")
          ? {
              events: {
                [`${updateId}:0`]: {
                  ...details.events[`${updateId}:0`],
                  choice_argument: {
                    transfer: {
                      ...details.events[`${updateId}:0`].choice_argument.transfer,
                      inputHoldingCids: ["00different"],
                    },
                  },
                },
              },
            }
          : listResponse,
      ),
      { status: 200 },
    )) as typeof fetch;

  assert.equal(
    await findLoopDataPurchaseUpdateId(expected, {
      baseUrl: "https://data.example",
      apiKey: null,
      fetch: fetcher,
    }),
    updateId,
  );
});

test("Loop Data confirmation rejects a different memo or amount", async () => {
  const fetcher = (async (input: RequestInfo | URL) =>
    new Response(JSON.stringify(String(input).includes("/api/transactions/") ? details : listResponse), {
      status: 200,
    })) as typeof fetch;

  assert.equal(
    await findLoopDataPurchaseUpdateId(
      { ...expected, memo: "splice/memo:member-id=PAR::someone-else" },
      { baseUrl: "https://data.example", apiKey: null, fetch: fetcher },
    ),
    null,
  );
  assert.equal(
    await findLoopDataPurchaseUpdateId(
      { ...expected, amount: "1.00" },
      { baseUrl: "https://data.example", apiKey: null, fetch: fetcher },
    ),
    null,
  );
});

test("Lighthouse confirmation sends Bearer auth and manual redirects when LIGHTHOUSE_API_KEY is configured", async () => {
  const seenHeaders: Array<Record<string, string>> = [];
  const seenRedirects: Array<RequestRedirect | undefined> = [];

  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    seenHeaders.push((init?.headers ?? {}) as Record<string, string>);
    seenRedirects.push(init?.redirect);
    return new Response(
      JSON.stringify(String(input).includes("/api/transactions/") ? details : listResponse),
      { status: 200 },
    );
  }) as typeof fetch;

  const found = await findLoopDataPurchaseUpdateId(expected, {
    env: {
      APP_NETWORK: "mainnet",
      LIGHTHOUSE_API_KEY: "Bearer secret-lighthouse-token",
    },
    fetch: fetcher,
  });

  assert.equal(found, updateId);
  assert.equal(seenHeaders.length, 2);
  for (const headers of seenHeaders) {
    assert.equal(headers.authorization, "Bearer secret-lighthouse-token");
  }
  assert.deepEqual(seenRedirects, ["manual", "manual"]);
});

test("Lighthouse confirmation matches legacy AmuletRules_BuyMemberTraffic purchases", async () => {
  const legacy: LegacyLoopDataPurchase = {
    kind: "legacy",
    senderPartyId: "alice::1220sender",
    memberId: "PAR::FCS-3::1220member",
    synchronizerId: "global-domain::1220",
    trafficBytes: 1_000_000,
    submittedAfter: "2026-11-26T16:57:00.000Z",
  };

  const fetcher = (async (input: RequestInfo | URL) =>
    new Response(
      JSON.stringify(
        String(input).includes("/api/transactions/")
          ? {
              events: {
                [`${updateId}:0`]: {
                  acting_parties: [legacy.senderPartyId],
                  choice: "AmuletRules_BuyMemberTraffic",
                  choice_argument: {
                    provider: legacy.senderPartyId,
                    memberId: legacy.memberId,
                    synchronizerId: legacy.synchronizerId,
                    trafficAmount: String(legacy.trafficBytes),
                  },
                },
              },
            }
          : {
              transactions: [
                {
                  update_id: updateId,
                  record_time: "2026-11-26T16:57:59.000Z",
                },
              ],
            },
      ),
      { status: 200 },
    )) as typeof fetch;

  assert.equal(
    await findLoopDataPurchaseUpdateId(legacy, {
      baseUrl: "https://lighthouse.xyz",
      apiKey: null,
      fetch: fetcher,
    }),
    updateId,
  );
  assert.equal(
    await findLoopDataPurchaseUpdateId(
      { ...legacy, trafficBytes: 2_000_000 },
      { baseUrl: "https://lighthouse.xyz", apiKey: null, fetch: fetcher },
    ),
    null,
  );
});

test("Loop Data / Lighthouse base URL and API key follow the configured network", () => {
  assert.equal(
    loopDataBaseUrl({ APP_NETWORK: "devnet" }),
    "https://data.devnet.looptech.io",
  );
  assert.equal(
    loopDataBaseUrl({ LOOP_DATA_BASE_URL: "https://data.internal/" }),
    "https://data.internal",
  );
  assert.equal(
    loopDataBaseUrl({
      LIGHTHOUSE_API_BASE_URL: "https://lighthouse.internal/",
      LOOP_DATA_BASE_URL: "https://data.internal/",
    }),
    "https://lighthouse.internal",
  );
  assert.equal(
    loopDataBaseUrl({ APP_NETWORK: "mainnet", LIGHTHOUSE_API_KEY: "lh_live_123" }),
    "https://lighthouse.xyz",
  );
  assert.equal(
    lighthouseApiKey({ LIGHTHOUSE_API_KEY: "  Bearer lh_live_123  " }),
    "lh_live_123",
  );
});

test("Loop Data confirmation surfaces a clean error on HTML responses", async () => {
  const fetcher = (async () =>
    new Response("<!DOCTYPE html><html><body>502 Bad Gateway</body></html>", {
      status: 200,
      headers: { "content-type": "text/html" },
    })) as typeof fetch;

  await assert.rejects(
    findLoopDataPurchaseUpdateId(expected, {
      baseUrl: "https://data.example",
      apiKey: null,
      fetch: fetcher,
    }),
    /Lighthouse API returned non-JSON for party transactions\./,
  );
});
