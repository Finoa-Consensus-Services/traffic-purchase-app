import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { RESERVED_TRAFFIC_PURCHASE_RECEIVER_PARTY_ID } from "@/lib/purchase/traffic-receiver";
import { POST } from "./route";

const originalFetch = globalThis.fetch;
const originalBaseUrl = process.env.LOOP_DATA_BASE_URL;
const originalReceiver = process.env.TRAFFIC_PURCHASE_RECEIVER_PARTY_ID;

afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalBaseUrl === undefined) delete process.env.LOOP_DATA_BASE_URL;
  else process.env.LOOP_DATA_BASE_URL = originalBaseUrl;
  if (originalReceiver === undefined) delete process.env.TRAFFIC_PURCHASE_RECEIVER_PARTY_ID;
  else process.env.TRAFFIC_PURCHASE_RECEIVER_PARTY_ID = originalReceiver;
});

function validTransfer(overrides: Record<string, unknown> = {}) {
  return {
    senderPartyId: "alice::1220",
    receiverPartyId: RESERVED_TRAFFIC_PURCHASE_RECEIVER_PARTY_ID,
    amount: "12.5",
    memo: "splice/memo:member-id=PAR::member&synchronizer-id=global-domain::1220&migration-id=1&forfeit-validator-reward-coupon=true",
    inputHoldingCids: ["00holding"],
    submittedAfter: new Date(Date.now() - 1_000).toISOString(),
    ...overrides,
  };
}

test("POST /api/purchase/confirmation validates the reviewed transfer, receiver pin, and memo structure", async () => {
  let calledFetch = false;
  globalThis.fetch = (async () => {
    calledFetch = true;
    return new Response("unexpected", { status: 500 });
  }) as typeof fetch;

  const incomplete = await POST(
    new Request("http://localhost/api/purchase/confirmation", {
      method: "POST",
      body: JSON.stringify({ senderPartyId: "alice::1220" }),
    }),
  );
  assert.equal(incomplete.status, 400);

  const wrongReceiver = await POST(
    new Request("http://localhost/api/purchase/confirmation", {
      method: "POST",
      body: JSON.stringify(validTransfer({ receiverPartyId: "arbitrary-party::1220" })),
    }),
  );
  assert.equal(wrongReceiver.status, 400);

  const malformedMemo = await POST(
    new Request("http://localhost/api/purchase/confirmation", {
      method: "POST",
      body: JSON.stringify(validTransfer({ memo: "splice/memo:arbitrary" })),
    }),
  );
  assert.equal(malformedMemo.status, 400);
  assert.equal(calledFetch, false);
});

test("POST /api/purchase/confirmation returns a matching Loop Data update", async () => {
  process.env.LOOP_DATA_BASE_URL = "https://data.example";
  const updateId =
    "12201dfe7a8ee46330cd355818379864691f93bab3ca6e3957d410863b0ea8bb147f";
  const transfer = validTransfer();
  globalThis.fetch = (async (input: RequestInfo | URL) =>
    new Response(
      JSON.stringify(
        String(input).includes("/api/transactions/")
          ? {
              events: {
                [`${updateId}:0`]: {
                  acting_parties: [transfer.senderPartyId],
                  choice: "TransferFactory_Transfer",
                  choice_argument: {
                    transfer: {
                      sender: transfer.senderPartyId,
                      receiver: transfer.receiverPartyId,
                      amount: transfer.amount,
                      inputHoldingCids: transfer.inputHoldingCids,
                      meta: { values: { memo: transfer.memo } },
                    },
                  },
                },
              },
            }
          : {
              transactions: [
                {
                  update_id: updateId,
                  record_time: new Date().toISOString(),
                  choice: "TransferFactory_Transfer",
                },
              ],
            },
      ),
      { status: 200 },
    )) as typeof fetch;

  const response = await POST(
    new Request("http://localhost/api/purchase/confirmation", {
      method: "POST",
      body: JSON.stringify(transfer),
    }),
  );
  const body = (await response.json()) as { ok: boolean; updateId: string };

  assert.equal(response.status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.updateId, updateId);
});
