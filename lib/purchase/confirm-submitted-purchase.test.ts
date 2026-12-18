import assert from "node:assert/strict";
import test from "node:test";
import {
  confirmSubmittedPurchase,
  isWalletWithoutUpdateId,
  type PurchaseLedgerReader,
  type SubmittedPurchaseTransaction,
} from "@/lib/purchase/confirm-submitted-purchase";
import type { PurchaseConfirmationRequest } from "@/lib/purchase/wait-for-purchase-confirmation";

const UPDATE_ID =
  "12201dfe7a8ee46330cd355818379864691f93bab3ca6e3957d410863b0ea8bb147f";
const OTHER_UPDATE_ID =
  "1220be58c29e65de40bf273be1dc2b266d43a9a002ea5b18955aeef7aac881bb471a";

const confirmationRequest: PurchaseConfirmationRequest = {
  senderPartyId: "alice::1220sender",
  receiverPartyId: "splice_traffic-manager::1220receiver",
  amount: "12.5",
  memo: "splice/memo:member-id=PAR::member&synchronizer-id=global-domain::1220&migration-id=1&forfeit-validator-reward-coupon=true",
  inputHoldingCids: ["00holding"],
  submittedAfter: "2026-12-18T08:00:00.000Z",
};

const baseTransaction = (
  overrides: Partial<SubmittedPurchaseTransaction> = {},
): SubmittedPurchaseTransaction => ({
  walletId: "loop",
  partyId: "alice::1220sender",
  networkId: "canton:da-devnet",
  commandId: "cmd-1",
  beginExclusive: 10,
  receipt: { commandId: "cmd-1", submittedAt: Date.now() },
  ...overrides,
});

test("isWalletWithoutUpdateId identifies Vala wallets", () => {
  assert.equal(isWalletWithoutUpdateId("vala"), true);
  assert.equal(isWalletWithoutUpdateId("hosted-vala"), true);
  assert.equal(isWalletWithoutUpdateId("loop"), false);
  assert.equal(isWalletWithoutUpdateId("console"), false);
});

test("Vala without an update ID immediately queries Lighthouse API without blocking on update-by-id", async () => {
  let confirmTransactionCalls = 0;
  let resolveCommandCalls = 0;
  const resolvedCommandIds: string[] = [];
  let lighthouseInitialDelayMs: number | undefined;

  const reader: PurchaseLedgerReader = {
    async confirmTransaction() {
      confirmTransactionCalls += 1;
      return { status: "unknown", reason: "No update id" };
    },
    async resolveCommand(options) {
      resolveCommandCalls += 1;
      resolvedCommandIds.push(options.commandId);
      // Simulate slow/hanging completions endpoint while Lighthouse responds first.
      await new Promise((resolve) => setTimeout(resolve, 100));
      return { status: "unknown", reason: "not found" };
    },
  };

  const outcome = await confirmSubmittedPurchase({
    transaction: baseTransaction({
      walletId: "vala",
      receipt: {
        commandId: "cmd-1",
        walletCommandId: "vala-backend-cmd-99",
        submittedAt: Date.now(),
      },
    }),
    signal: new AbortController().signal,
    reader,
    confirmationRequest,
    waitForLighthouse: async (_req, options) => {
      lighthouseInitialDelayMs = options.initialDelayMs;
      return UPDATE_ID;
    },
  });

  assert.deepEqual(outcome, { status: "confirmed", updateId: UPDATE_ID });
  assert.equal(confirmTransactionCalls, 0);
  assert.equal(lighthouseInitialDelayMs, 0);
  assert.ok(resolveCommandCalls >= 1);
  assert.equal(resolvedCommandIds[0], "cmd-1");
});

test("Vala keeps polling Lighthouse even after resolveCommand finishes with unknown", async () => {
  const checkedIds: string[] = [];
  const reader: PurchaseLedgerReader = {
    async confirmTransaction() {
      throw new Error("should not call confirmTransaction for Vala without updateId");
    },
    async resolveCommand(options) {
      checkedIds.push(options.commandId);
      return { status: "unknown", reason: "not indexed in completions" };
    },
  };

  const outcome = await confirmSubmittedPurchase({
    transaction: baseTransaction({
      walletId: "vala",
      receipt: {
        commandId: "cmd-1",
        walletCommandId: "vala-cmd-2",
        submittedAt: Date.now(),
      },
    }),
    signal: new AbortController().signal,
    reader,
    confirmationRequest,
    waitForLighthouse: async () => {
      await new Promise((resolve) => setTimeout(resolve, 25));
      return UPDATE_ID;
    },
  });

  assert.deepEqual(outcome, { status: "confirmed", updateId: UPDATE_ID });
  assert.deepEqual(checkedIds, ["cmd-1", "vala-cmd-2"]);
});

test("generic wallet without an update ID falls back to Lighthouse API after waiting when ledger hangs", async () => {
  let lighthouseStartedAt = 0;
  const startedAt = Date.now();
  let ledgerAborted = false;

  const reader: PurchaseLedgerReader = {
    async confirmTransaction({ signal }) {
      await new Promise<void>((resolve) => {
        signal?.addEventListener(
          "abort",
          () => {
            ledgerAborted = true;
            resolve();
          },
          { once: true },
        );
      });
      return { status: "unknown", reason: "aborted" };
    },
    async resolveCommand() {
      return { status: "unknown", reason: "not found" };
    },
  };

  const outcome = await confirmSubmittedPurchase({
    transaction: baseTransaction({ walletId: "console" }),
    signal: new AbortController().signal,
    reader,
    confirmationRequest,
    genericLighthouseDelayMs: 30,
    waitForLighthouse: async () => {
      lighthouseStartedAt = Date.now();
      return UPDATE_ID;
    },
  });

  assert.deepEqual(outcome, { status: "confirmed", updateId: UPDATE_ID });
  assert.ok(
    lighthouseStartedAt - startedAt >= 20,
    `expected Lighthouse fallback to wait before starting, got ${lighthouseStartedAt - startedAt}ms`,
  );
  assert.equal(ledgerAborted, true);
});

test("generic wallet without an update ID wakes Lighthouse immediately once ledger finishes unknown", async () => {
  const startedAt = Date.now();
  let lighthouseCalledAt = 0;

  const reader: PurchaseLedgerReader = {
    async confirmTransaction() {
      return { status: "unknown", reason: "no update id" };
    },
    async resolveCommand() {
      return { status: "unknown", reason: "empty completions" };
    },
  };

  const outcome = await confirmSubmittedPurchase({
    transaction: baseTransaction({ walletId: "bron" }),
    signal: new AbortController().signal,
    reader,
    confirmationRequest,
    genericLighthouseDelayMs: 5_000,
    waitForLighthouse: async () => {
      lighthouseCalledAt = Date.now();
      return UPDATE_ID;
    },
  });

  assert.deepEqual(outcome, { status: "confirmed", updateId: UPDATE_ID });
  assert.ok(
    lighthouseCalledAt - startedAt < 500,
    `expected early wake instead of waiting 5s, took ${lighthouseCalledAt - startedAt}ms`,
  );
});

test("generic wallet without an update ID prefers ledger confirmation when it resolves before the grace wait", async () => {
  let lighthouseCalls = 0;
  const reader: PurchaseLedgerReader = {
    async confirmTransaction() {
      return { status: "confirmed", updateId: OTHER_UPDATE_ID };
    },
    async resolveCommand() {
      return { status: "unknown", reason: "unused" };
    },
  };

  const outcome = await confirmSubmittedPurchase({
    transaction: baseTransaction({ walletId: "loop" }),
    signal: new AbortController().signal,
    reader,
    confirmationRequest,
    genericLighthouseDelayMs: 100,
    waitForLighthouse: async () => {
      lighthouseCalls += 1;
      return UPDATE_ID;
    },
  });

  assert.deepEqual(outcome, { status: "confirmed", updateId: OTHER_UPDATE_ID });
  assert.equal(lighthouseCalls, 0);
});

test("no-receipt unknown submission stays fast and returns unknown when neither ledger nor Lighthouse sees it", async () => {
  let onceCalls = 0;
  let pollCalls = 0;
  const reader: PurchaseLedgerReader = {
    async confirmTransaction() {
      return { status: "unknown", reason: "no receipt" };
    },
    async resolveCommand() {
      return { status: "unknown", reason: "not found" };
    },
  };

  const outcome = await confirmSubmittedPurchase({
    transaction: baseTransaction({ receipt: undefined }),
    signal: new AbortController().signal,
    reader,
    confirmationRequest,
    checkLighthouseOnce: async () => {
      onceCalls += 1;
      return null;
    },
    waitForLighthouse: async () => {
      pollCalls += 1;
      return UPDATE_ID;
    },
  });

  assert.equal(outcome.status, "unknown");
  assert.equal(onceCalls, 1);
  assert.equal(pollCalls, 0);
});

test("wallet returning a valid 1220 update ID accepts it when update-by-id is unavailable", async () => {
  const reader: PurchaseLedgerReader = {
    async confirmTransaction() {
      throw new Error("update-by-id unsupported");
    },
    async resolveCommand() {
      return { status: "unknown", reason: "unsupported" };
    },
  };

  const outcome = await confirmSubmittedPurchase({
    transaction: baseTransaction({
      receipt: {
        commandId: "cmd-1",
        updateId: UPDATE_ID,
        submittedAt: Date.now(),
      },
    }),
    signal: new AbortController().signal,
    reader,
    confirmationRequest,
  });

  assert.deepEqual(outcome, { status: "confirmed", updateId: UPDATE_ID });
});
