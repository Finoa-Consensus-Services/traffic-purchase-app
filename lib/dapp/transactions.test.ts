import assert from "node:assert/strict";
import test from "node:test";
import { errorCodes, providerErrors } from "@canton-network/core-rpc-errors";
import type {
  PrepareExecuteAndWaitResult,
  PrepareExecuteParams,
  StatusEvent,
  TxChangedEvent,
} from "@canton-network/dapp-sdk";
import { subscribeWalletSignatureApproval } from "./signature-approval";
import {
  submitPrepareExecute,
  submitPrepareExecuteWithLegacyFallback,
  type SubmitProvider,
} from "./transactions";

const baseParams: PrepareExecuteParams = {
  commandId: "cmd-1",
  commands: [],
};

const browserStatus = {
  provider: { id: "browser:ext:test", providerType: "browser" },
} as StatusEvent;

const remoteStatus = {
  provider: { id: "remote:test", providerType: "remote" },
} as StatusEvent;

function createMockProvider(
  onPrepare: (
    params: PrepareExecuteParams,
    emit: (event: TxChangedEvent) => void,
  ) => Promise<void>,
): { provider: SubmitProvider; listenerCount: () => number } {
  const listeners = new Set<(event: TxChangedEvent) => void>();
  const emit = (event: TxChangedEvent) => {
    for (const listener of [...listeners]) {
      listener(event);
    }
  };
  return {
    listenerCount: () => listeners.size,
    provider: {
      on(_event, listener) {
        listeners.add(listener);
      },
      removeListener(_event, listener) {
        listeners.delete(listener);
      },
      async request({ params }) {
        await onPrepare(params, emit);
        return null;
      },
    },
  };
}

test("submitPrepareExecute uses prepareExecuteAndWait for sync-capable providers", async () => {
  const ok = await submitPrepareExecute(baseParams, browserStatus, {
    prepareExecuteAndWait: async () => ({
      tx: {
        status: "executed",
        commandId: "cmd-1",
        payload: { updateId: "1220abcd", completionOffset: 10 },
      },
    }),
  });
  assert.deepEqual(ok, { ok: true, commandId: "cmd-1", updateId: "1220abcd" });

  const failed = await submitPrepareExecute(baseParams, browserStatus, {
    prepareExecuteAndWait: async () =>
      ({
        tx: { status: "failed", commandId: "cmd-1" },
      }) as unknown as PrepareExecuteAndWaitResult,
  });
  assert.equal(failed.ok, false);
  if (!failed.ok) {
    assert.equal(failed.message, "Transaction failed");
  }
});

test("txChanged finishes the purchase while prepareExecuteAndWait is still open", async () => {
  const listeners = new Set<(event: TxChangedEvent) => void>();
  let prepareCalls = 0;
  const provider: SubmitProvider = {
    on(_event, listener) {
      listeners.add(listener);
    },
    removeListener(_event, listener) {
      listeners.delete(listener);
    },
    async request() {
      prepareCalls += 1;
      return null;
    },
  };

  const result = await submitPrepareExecute(baseParams, browserStatus, {
    prepareExecuteAndWait: () =>
      new Promise<PrepareExecuteAndWaitResult>(() => {
        queueMicrotask(() => {
          for (const listener of listeners) {
            listener({
              status: "executed",
              commandId: "cmd-1",
              payload: { updateId: "1220signed", completionOffset: 4 },
            } as TxChangedEvent);
          }
        });
      }),
    provider,
  });

  assert.deepEqual(result, { ok: true, commandId: "cmd-1", updateId: "1220signed" });
  assert.equal(prepareCalls, 0);
  assert.equal(listeners.size, 0);
});

test("prepareExecuteAndWait accepts Vala's update id when status is omitted", async () => {
  const result = await submitPrepareExecute(baseParams, browserStatus, {
    prepareExecuteAndWait: async () =>
      ({
        tx: {
          commandId: "cmd-1",
          payload: {
            updateId:
              "1220fecae432eb780ec8a0c4d9831b72f70906faa4f6c07b57ce3508c4e800be5def",
          },
        },
      }) as unknown as PrepareExecuteAndWaitResult,
  });

  assert.deepEqual(result, {
    ok: true,
    commandId: "cmd-1",
    updateId:
      "1220fecae432eb780ec8a0c4d9831b72f70906faa4f6c07b57ce3508c4e800be5def",
  });
});

test("PartyLayer receipt finishes the purchase without a second wallet request", async () => {
  let walletRequests = 0;
  const result = await submitPrepareExecute(baseParams, browserStatus, {
    partyLayerSubmit: async () => {
      walletRequests += 1;
      return {
        updateId:
          "1220fecae432eb780ec8a0c4d9831b72f70906faa4f6c07b57ce3508c4e800be5def",
      };
    },
    prepareExecuteAndWait: async () => {
      walletRequests += 1;
      throw new Error("prepareExecuteAndWait should not run for PartyLayer");
    },
  });

  assert.equal(walletRequests, 1);
  assert.deepEqual(result, {
    ok: true,
    commandId: "cmd-1",
    updateId:
      "1220fecae432eb780ec8a0c4d9831b72f70906faa4f6c07b57ce3508c4e800be5def",
  });
});

test("Loop Data remains the fallback when PartyLayer does not report an update", async () => {
  const result = await submitPrepareExecute(baseParams, browserStatus, {
    partyLayerSubmit: () => new Promise(() => {}),
    confirmExecuted: async () =>
      "1220fecae432eb780ec8a0c4d9831b72f70906faa4f6c07b57ce3508c4e800be5def",
  });

  assert.deepEqual(result, {
    ok: true,
    commandId: "cmd-1",
    updateId:
      "1220fecae432eb780ec8a0c4d9831b72f70906faa4f6c07b57ce3508c4e800be5def",
  });
});

test("ledger confirmation finishes while the wallet callback is still open", async () => {
  const { provider, listenerCount } = createMockProvider(async () => {});
  const result = await submitPrepareExecute(baseParams, browserStatus, {
    confirmExecuted: async () => "1220confirmed",
    prepareExecuteAndWait: () => new Promise<PrepareExecuteAndWaitResult>(() => {}),
    provider,
  });

  assert.deepEqual(result, {
    ok: true,
    commandId: "cmd-1",
    updateId: "1220confirmed",
  });
  assert.equal(listenerCount(), 0);
});

test("submitPrepareExecute falls back only when prepareExecuteAndWait is unsupported", async () => {
  const { provider, listenerCount } = createMockProvider(async (_params, emit) => {
    emit({
      status: "executed",
      commandId: "wallet-assigned-id",
      payload: { updateId: "1220ef01", completionOffset: 12 },
    } as TxChangedEvent);
  });

  const result = await submitPrepareExecute(baseParams, browserStatus, {
    prepareExecuteAndWait: async () => {
      throw providerErrors.unsupportedMethod("prepareExecuteAndWait not implemented");
    },
    provider,
  });
  assert.deepEqual(result, {
    ok: true,
    commandId: "wallet-assigned-id",
    updateId: "1220ef01",
  });
  assert.equal(listenerCount(), 0);
});

test("an unknown prepareExecuteAndWait error never submits a second request", async () => {
  let fallbackRequests = 0;
  const { provider } = createMockProvider(async () => {
    fallbackRequests += 1;
  });

  const result = await submitPrepareExecute(baseParams, browserStatus, {
    prepareExecuteAndWait: async () => {
      throw new Error("Response channel closed after submission");
    },
    provider,
  });

  assert.equal(result.ok, false);
  assert.equal(fallbackRequests, 0);
  if (!result.ok) {
    assert.equal(result.kind, "unknown");
    assert.equal(result.safeToRetry, false);
  }
});

test("submitPrepareExecute skips prepareExecuteAndWait for remote providers and handles txChanged failure", async () => {
  let syncCalled = false;
  const { provider, listenerCount } = createMockProvider(async (_params, emit) => {
    emit({ status: "failed", commandId: "cmd-1" } as TxChangedEvent);
  });

  const result = await submitPrepareExecute(baseParams, remoteStatus, {
    prepareExecuteAndWait: async () => {
      syncCalled = true;
      return { tx: { status: "executed", commandId: "cmd-1", payload: { updateId: "1220", completionOffset: 1 } } };
    },
    provider,
  });
  assert.equal(syncCalled, false);
  assert.equal(result.ok, false);
  assert.equal(listenerCount(), 0);
});

test("submitPrepareExecute cleans up listener on prepareExecute rejection and surfaces timeouts", async () => {
  const rejected = createMockProvider(async () => {
    throw providerErrors.userRejectedRequest("User declined");
  });
  const rejectOutcome = await submitPrepareExecute(baseParams, remoteStatus, {
    provider: rejected.provider,
  });
  assert.equal(rejectOutcome.ok, false);
  if (!rejectOutcome.ok) {
    assert.equal(rejectOutcome.code, errorCodes.provider.userRejectedRequest);
    assert.equal(rejectOutcome.timedOut, false);
    assert.equal(rejectOutcome.kind, "rejected");
    assert.equal(rejectOutcome.safeToRetry, true);
  }
  assert.equal(rejected.listenerCount(), 0);

  const silent = createMockProvider(async () => {});
  const timeoutOutcome = await submitPrepareExecute(baseParams, remoteStatus, {
    provider: silent.provider,
    timeoutMs: 15,
  });
  assert.equal(timeoutOutcome.ok, false);
  if (!timeoutOutcome.ok) {
    assert.equal(timeoutOutcome.timedOut, true);
    assert.equal(timeoutOutcome.kind, "unknown");
    assert.equal(timeoutOutcome.safeToRetry, false);
  }
  assert.equal(silent.listenerCount(), 0);

  const noProvider = await submitPrepareExecute(baseParams, remoteStatus, {});
  assert.equal(noProvider.ok, false);
  if (!noProvider.ok) {
    assert.match(noProvider.message, /Connect a wallet/);
  }
});

test("submitPrepareExecuteWithLegacyFallback retries legacy only on unsupported operations", async () => {
  const legacyParams: PrepareExecuteParams = { commandId: "cmd-legacy", commands: [] };

  let calls = 0;
  const unsupported = createMockProvider(async (params, emit) => {
    calls += 1;
    if (calls === 1) {
      throw providerErrors.unsupportedMethod("TransferFactory unsupported");
    }
    emit({
      status: "executed",
      commandId: params.commandId,
      payload: { updateId: "1220legacy", completionOffset: 2 },
    } as TxChangedEvent);
  });

  const fallback = await submitPrepareExecuteWithLegacyFallback(
    baseParams,
    legacyParams,
    remoteStatus,
    { provider: unsupported.provider },
  );
  assert.equal(fallback.ok, true);
  assert.equal(fallback.usedPath, "legacy-fallback");
  assert.equal(calls, 2);

  let userRejectCalls = 0;
  const userReject = createMockProvider(async () => {
    userRejectCalls += 1;
    throw providerErrors.userRejectedRequest("User clicked cancel");
  });

  const noFallback = await submitPrepareExecuteWithLegacyFallback(
    baseParams,
    legacyParams,
    remoteStatus,
    { provider: userReject.provider },
  );
  assert.equal(noFallback.ok, false);
  assert.equal(noFallback.usedPath, "primary");
  assert.equal(userRejectCalls, 1);
});

test("only a signed event that carries a signature reports wallet approval", async () => {
  const approvals: string[] = [];
  const stop = subscribeWalletSignatureApproval((commandId) => {
    approvals.push(commandId);
  });
  const { provider, listenerCount } = createMockProvider(async (params, emit) => {
    const commandId = params.commandId ?? "cmd-1";
    emit({ status: "signed", commandId, payload: { signature: "cafebabe", signedBy: "", party: "alice::party" } });
    emit({
      status: "signed",
      commandId,
      payload: { signature: "cafebabe", signedBy: "participant", party: "alice::party" },
    });
    emit({
      status: "executed",
      commandId,
      payload: { updateId: "1220abcd", completionOffset: 1 },
    });
  });

  try {
    const result = await submitPrepareExecute(baseParams, remoteStatus, { provider });
    assert.equal(result.ok, true);
    assert.deepEqual(approvals, ["cmd-1"]);
    assert.equal(listenerCount(), 0);
  } finally {
    stop();
  }
});
