import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import {
  Cip103Provider,
  Cip103ProviderRpcError,
  loop,
  type Cip103JsPrepareSubmissionRequest,
  type Cip103LedgerApiRequest,
} from "@fivenorth/loop-sdk";
import type { AdapterContext, Session } from "@partylayer/core";
import {
  LOOP_SESSION_STORAGE_KEY,
  LoopCip103Adapter,
  PARTY_LAYER_SESSION_STORAGE_KEY,
} from "@/lib/dapp/loop-cip103-adapter";
import { resolveSubmittedUpdateId } from "@/lib/purchase/ledger-update-id";
import { subscribeWalletSignatureApproval } from "@/lib/dapp/signature-approval";

const account = {
  primary: true,
  partyId: "alice::1220abc",
  status: "allocated" as const,
  hint: "alice",
  publicKey: "public-key",
  namespace: "1220abc",
  networkId: "canton:devnet",
  signingProviderId: "loop",
};

const context = {
  appName: "Traffic purchase",
  network: "devnet",
  logger: {
    debug: () => {},
    info: () => {},
    warn: () => {},
    error: () => {},
  },
} as unknown as AdapterContext;

const session = {
  partyId: account.partyId,
} as Session;

const useBrowserEnvironment = (t: TestContext): void => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {},
  });
  t.after(() => {
    if (descriptor) {
      Object.defineProperty(globalThis, "window", descriptor);
      return;
    }
    Reflect.deleteProperty(globalThis, "window");
  });
};

const useBrowserStorage = (t: TestContext): Set<string> => {
  const keys = new Set([LOOP_SESSION_STORAGE_KEY, PARTY_LAYER_SESSION_STORAGE_KEY]);
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      localStorage: {
        removeItem: (key: string) => keys.delete(key),
      },
    },
  });
  t.after(() => {
    if (descriptor) {
      Object.defineProperty(globalThis, "window", descriptor);
      return;
    }
    Reflect.deleteProperty(globalThis, "window");
  });
  return keys;
};

const createAdapter = (
  provider: Cip103Provider,
  initCalls: Array<Parameters<typeof loop.init>[0]> = [],
): LoopCip103Adapter =>
  new LoopCip103Adapter({
    init: (options) => {
      initCalls.push(options);
    },
    getCip103Provider: () => provider,
  });

const connectAdapter = async (
  adapter: LoopCip103Adapter,
): Promise<void> => {
  await adapter.connect(context);
};

test("Loop CIP-0103 adapter omits separate transaction signing", () => {
  const adapter = createAdapter(new Cip103Provider());

  assert.deepEqual(adapter.getCapabilities(), [
    "connect",
    "disconnect",
    "restore",
    "submitTransaction",
    "ledgerApi",
  ]);
  assert.equal(adapter.getCapabilities().includes("signTransaction"), false);
});

test("Loop CIP-0103 adapter connects through the native provider", async (t) => {
  useBrowserEnvironment(t);
  const initCalls: Array<Parameters<typeof loop.init>[0]> = [];
  const provider = new Cip103Provider({
    connect: async () => ({
      isConnected: true,
      isNetworkConnected: true,
    }),
    getPrimaryAccount: async () => account,
    getActiveNetwork: async () => ({ networkId: account.networkId }),
  });
  const adapter = createAdapter(provider, initCalls);

  const result = await adapter.connect(context, { timeoutMs: 10_000 });

  assert.equal(result.partyId, account.partyId);
  assert.equal(result.session.network, "canton:da-devnet");
  assert.equal(initCalls.length, 1);
  assert.equal(initCalls[0]?.network, "devnet");
  assert.deepEqual(initCalls[0]?.options, {
    openMode: "popup",
    requestSigningMode: "popup",
  });
});

test("Loop CIP-0103 adapter rejects a wallet on another network after a fresh retry", async (t) => {
  useBrowserEnvironment(t);
  const initCalls: Array<Parameters<typeof loop.init>[0]> = [];
  let connectCalls = 0;
  const provider = new Cip103Provider({
    connect: async () => {
      connectCalls += 1;
      return {
        isConnected: true,
        isNetworkConnected: true,
      };
    },
    getPrimaryAccount: async () => ({ ...account, networkId: "canton:mainnet" }),
    getActiveNetwork: async () => ({ networkId: "canton:mainnet" }),
  });
  const adapter = createAdapter(provider, initCalls);

  await assert.rejects(
    adapter.connect(
      { ...context, network: "canton:da-devnet" },
      { timeoutMs: 10_000 },
    ),
    /requires canton:da-devnet/,
  );

  assert.equal(initCalls[0]?.network, "devnet");
  assert.equal(initCalls.length, 1);
  assert.equal(connectCalls, 2);
});

test("Loop CIP-0103 adapter clears stale sessions and reconnects once", async (t) => {
  const storedKeys = useBrowserStorage(t);
  const staleProvider = new Cip103Provider({
    connect: async () => ({ isConnected: true, isNetworkConnected: true }),
    disconnect: async () => null,
    getPrimaryAccount: async () => {
      throw new Error("Unauthorized stale session");
    },
    getActiveNetwork: async () => ({ networkId: account.networkId }),
  });
  const freshProvider = new Cip103Provider({
    connect: async () => ({ isConnected: true, isNetworkConnected: true }),
    getPrimaryAccount: async () => account,
    getActiveNetwork: async () => ({ networkId: account.networkId }),
  });
  const providers = [staleProvider, freshProvider];
  const adapter = new LoopCip103Adapter({
    init: () => {},
    getCip103Provider: () => providers.shift() ?? freshProvider,
  });

  const result = await adapter.connect(context);

  assert.equal(result.partyId, account.partyId);
  assert.deepEqual([...storedKeys], []);
});

test("Loop reconnects after PartyLayer resets when its adapter instance is retained", async (t) => {
  const storedKeys = useBrowserStorage(t);
  const initCalls: Array<Parameters<typeof loop.init>[0]> = [];
  let connectCalls = 0;
  let disconnectCalls = 0;
  const provider = new Cip103Provider({
    connect: async () => {
      if (initCalls.length > 1) {
        throw new Error(
          "Loop was reinitialized; reload before using this provider",
        );
      }
      connectCalls += 1;
      return { isConnected: true, isNetworkConnected: true };
    },
    disconnect: async () => {
      disconnectCalls += 1;
      return null;
    },
    getPrimaryAccount: async () => account,
    getActiveNetwork: async () => ({ networkId: account.networkId }),
  });
  const adapter = createAdapter(provider, initCalls);

  await adapter.connect(context);
  await adapter.disconnect(context, session);
  await adapter.connect(context);

  assert.equal(initCalls.length, 1);
  assert.equal(connectCalls, 2);
  assert.equal(disconnectCalls, 1);
  assert.deepEqual([...storedKeys], []);
});

test("Loop CIP-0103 adapter forwards ledger-end without a legacy allowlist", async (t) => {
  useBrowserEnvironment(t);
  let ledgerRequest: Cip103LedgerApiRequest | undefined;
  const provider = new Cip103Provider({
    connect: async () => ({
      isConnected: true,
      isNetworkConnected: true,
    }),
    getPrimaryAccount: async () => account,
    getActiveNetwork: async () => ({ networkId: account.networkId }),
    ledgerApi: async (request) => {
      ledgerRequest = request;
      return { offset: 42 };
    },
  });
  const adapter = createAdapter(provider);
  await connectAdapter(adapter);

  const result = await adapter.ledgerApi(context, session, {
    requestMethod: "GET",
    resource: "/v2/state/ledger-end",
  });

  assert.deepEqual(ledgerRequest, {
    requestMethod: "get",
    resource: "/v2/state/ledger-end",
  });
  assert.equal(result.response, '{"offset":42}');
});

test("Loop completions lookup sends a plain resource its ledger proxy accepts", async (t) => {
  useBrowserEnvironment(t);
  const updateId = `1220${"ab".repeat(32)}`;
  const resources: string[] = [];
  const queries: unknown[] = [];
  const provider = new Cip103Provider({
    connect: async () => ({
      isConnected: true,
      isNetworkConnected: true,
    }),
    getPrimaryAccount: async () => account,
    getActiveNetwork: async () => ({ networkId: account.networkId }),
    ledgerApi: async (request) => {
      resources.push(request.resource);
      queries.push(request.query);
      if (request.resource.includes("?")) {
        throw new Cip103ProviderRpcError(-32002, "Ledger access unavailable");
      }
      return [
        {
          completionResponse: {
            Completion: {
              value: { commandId: "traffic-purchase-42", updateId },
            },
          },
        },
      ];
    },
  });
  const adapter = createAdapter(provider);
  await connectAdapter(adapter);

  const resolved = await resolveSubmittedUpdateId(
    async (params) =>
      JSON.parse((await adapter.ledgerApi(context, session, params)).response),
    {
      partyId: account.partyId,
      commandOrSubmissionIds: ["traffic-purchase-42"],
      beginExclusive: 10,
      attempts: 1,
    },
  );

  assert.equal(resolved, updateId);
  assert.deepEqual(resources, ["/v2/commands/completions"]);
  assert.deepEqual(queries, [
    { limit: "100", stream_idle_timeout_ms: "500" },
  ]);

  const restored = await adapter.ledgerApi(context, session, {
    requestMethod: "POST",
    resource: "/v2/commands/completions?limit=1",
  });
  assert.equal(JSON.parse(restored.response)[0].completionResponse.Completion.value.updateId, updateId);
  assert.deepEqual(resources.at(-1), "/v2/commands/completions");
  assert.deepEqual(queries.at(-1), {
    limit: "100",
    stream_idle_timeout_ms: "500",
  });
});

test("Loop reports a signature approval and ignores a signed status with no signature", async (t) => {
  useBrowserEnvironment(t);
  const approvals: string[] = [];
  const stop = subscribeWalletSignatureApproval((commandId) => {
    approvals.push(commandId);
  });
  const provider = new Cip103Provider({
    connect: async () => ({
      isConnected: true,
      isNetworkConnected: true,
    }),
    getPrimaryAccount: async () => account,
    getActiveNetwork: async () => ({ networkId: account.networkId }),
    prepareExecuteAndWait: async (request) => {
      provider.emit("txChanged", {
        status: "signed",
        commandId: request.commandId,
      });
      provider.emit("txChanged", {
        status: "signed",
        commandId: request.commandId,
        payload: {
          signature: "cafebabe",
          signedBy: account.namespace,
          party: account.partyId,
        },
      });
      return {
        tx: {
          status: "executed",
          commandId: request.commandId ?? "missing",
          payload: { updateId: "update-42", completionOffset: 42 },
        },
      };
    },
  });
  const adapter = createAdapter(provider);
  await connectAdapter(adapter);
  try {
    await adapter.submitTransaction(context, session, {
      signedTx: {
        commandId: "traffic-purchase-42",
        commands: [{ ExerciseCommand: { templateId: "pkg:Module:Template" } }],
      },
    });
    assert.deepEqual(approvals, ["traffic-purchase-42"]);
  } finally {
    stop();
  }
});

test("Loop CIP-0103 adapter signs, submits, and waits in one request", async (t) => {
  useBrowserEnvironment(t);
  let submitted: Cip103JsPrepareSubmissionRequest | undefined;
  const provider = new Cip103Provider({
    connect: async () => ({
      isConnected: true,
      isNetworkConnected: true,
    }),
    getPrimaryAccount: async () => account,
    getActiveNetwork: async () => ({ networkId: account.networkId }),
    prepareExecuteAndWait: async (request) => {
      submitted = request;
      return {
        tx: {
          status: "executed",
          commandId: request.commandId ?? "missing",
          payload: {
            updateId: "update-42",
            completionOffset: 42,
          },
        },
      };
    },
  });
  const adapter = createAdapter(provider);
  await connectAdapter(adapter);
  const prepareExecute: Cip103JsPrepareSubmissionRequest = {
    commandId: "traffic-purchase-42",
    commands: [{ ExerciseCommand: { templateId: "pkg:Module:Template" } }],
  };

  const result = await adapter.submitTransaction(context, session, {
    signedTx: prepareExecute,
  });

  assert.equal(submitted, prepareExecute);
  assert.deepEqual(result, {
    commandId: "traffic-purchase-42",
    completionOffset: 42,
    submittedAt: result.submittedAt,
    updateId: "update-42",
  });
});

test("Loop CIP-0103 adapter identifies wallet-side preparation failures", async (t) => {
  useBrowserEnvironment(t);
  const provider = new Cip103Provider({
    connect: async () => ({
      isConnected: true,
      isNetworkConnected: true,
    }),
    getPrimaryAccount: async () => account,
    getActiveNetwork: async () => ({ networkId: account.networkId }),
    prepareExecuteAndWait: async () => {
      throw new Error("Couldn't prepare this transaction");
    },
  });
  const adapter = createAdapter(provider);
  await connectAdapter(adapter);

  await assert.rejects(
    adapter.submitTransaction(context, session, {
      signedTx: {
        commandId: "traffic-purchase-failed",
        commands: [
          { ExerciseCommand: { templateId: "pkg:Module:Template" } },
        ],
      },
    }),
    /Loop transaction preparation failed \(-32603\): Couldn't prepare this transaction/,
  );
});
