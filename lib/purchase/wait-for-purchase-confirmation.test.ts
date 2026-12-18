import assert from "node:assert/strict";
import test from "node:test";
import {
  purchaseConfirmationFromPrepare,
  waitForPurchaseConfirmation,
  type PurchaseConfirmationRequest,
} from "@/lib/purchase/wait-for-purchase-confirmation";

const expected: PurchaseConfirmationRequest = {
  senderPartyId: "alice::1220",
  receiverPartyId: "splice_traffic-manager::1220",
  amount: "12.5",
  memo: "splice/memo:member-id=PAR::member",
  inputHoldingCids: ["00holding"],
  submittedAfter: "2026-11-26T16:57:00.000Z",
};

test("purchaseConfirmationFromPrepare reads the submitted transfer", () => {
  assert.deepEqual(
    purchaseConfirmationFromPrepare(
      {
        commands: [
          {
            ExerciseCommand: {
              choice: "TransferFactory_Transfer",
              choiceArgument: {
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
        ],
      },
      expected.submittedAfter,
    ),
    expected,
  );
  assert.equal(purchaseConfirmationFromPrepare({ commands: [] }, expected.submittedAfter), null);
});

test("purchaseConfirmationFromPrepare reads a legacy AmuletRules_BuyMemberTraffic command", () => {
  assert.deepEqual(
    purchaseConfirmationFromPrepare(
      {
        synchronizerId: "global-domain::1220",
        commands: [
          {
            ExerciseCommand: {
              choice: "AmuletRules_BuyMemberTraffic",
              choiceArgument: {
                provider: "alice::1220",
                memberId: "PAR::member::1220",
                trafficAmount: 1_000_000,
              },
            },
          },
        ],
      },
      expected.submittedAfter,
    ),
    {
      kind: "legacy",
      senderPartyId: "alice::1220",
      memberId: "PAR::member::1220",
      synchronizerId: "global-domain::1220",
      trafficBytes: 1_000_000,
      submittedAfter: expected.submittedAfter,
    },
  );
});

test("waitForPurchaseConfirmation returns a confirmed ledger update", async () => {
  const updateId =
    "12201dfe7a8ee46330cd355818379864691f93bab3ca6e3957d410863b0ea8bb147f";
  const controller = new AbortController();
  const fetcher = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    assert.equal(init?.method, "POST");
    assert.deepEqual(JSON.parse(String(init?.body)), expected);
    return new Response(JSON.stringify({ ok: true, updateId }), { status: 200 });
  }) as typeof fetch;

  assert.equal(
    await waitForPurchaseConfirmation(expected, {
      fetch: fetcher,
      signal: controller.signal,
    }),
    updateId,
  );
});

test("waitForPurchaseConfirmation ignores non-Canton update IDs until a real 1220 update arrives", async () => {
  const updateId =
    "12201dfe7a8ee46330cd355818379864691f93bab3ca6e3957d410863b0ea8bb147f";
  let calls = 0;
  const controller = new AbortController();
  const fetcher = (async () => {
    calls += 1;
    if (calls === 1) {
      return new Response(JSON.stringify({ ok: true, updateId: "not-a-canton-id" }), {
        status: 200,
      });
    }
    return new Response(JSON.stringify({ ok: true, updateId }), { status: 200 });
  }) as typeof fetch;

  assert.equal(
    await waitForPurchaseConfirmation(expected, {
      fetch: fetcher,
      signal: controller.signal,
      delayMs: 1,
    }),
    updateId,
  );
  assert.equal(calls, 2);
});
