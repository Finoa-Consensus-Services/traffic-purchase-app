import assert from "node:assert/strict";
import test from "node:test";
import type { AdapterContext, PersistedSession, Session } from "@partylayer/core";
import {
  CONSOLE_AMULET_TEMPLATE_ID,
  CONSOLE_EXTENSION_ID,
  ConsoleCip103Adapter,
  consoleActiveContractsFields,
  consoleExecuteFields,
  consoleLedgerFields,
  consoleNetwork,
  injectedConsoleProvider,
  isConsoleAnnouncement,
  normalizeConsoleActiveContracts,
  type ConsoleProvider,
} from "@/lib/dapp/console-cip103-adapter";
import { fetchAmuletBalanceCc } from "@/lib/purchase/amulet-ledger";

const account = {
  primary: true,
  partyId:
    "consolewallet-testtrafficapp::1220a6ca0b2855f714dd5cd18ada1d02e1f4b2ec3b0412dfb4a272b15538693fd91a",
  publicKey: "ljLxNZNBKSlJmqOM7GOXWlDRiX/testPublicKey=",
  networkId: "canton:devnet",
};

const context = {
  appName: "Traffic purchase",
  origin: "https://app-testnet.trafficpurchase.cc",
  network: "devnet",
  logger: {
    debug: () => {},
    info: () => {},
    warn: () => {},
    error: () => {},
  },
} as unknown as AdapterContext;

const session = { partyId: account.partyId, network: "devnet" } as Session;

/** Real DevNet response shape from Console's `/api/v1/token-standard/active-contracts/get`. */
const consoleDevnetActiveContracts = {
  items: [
    {
      workflowId: "",
      contractEntry: {
        JsActiveContract: {
          offset: 6868865,
          nodeId: 10,
          contractId:
            "00d4e493ad938890a6ca805bc5898ca67a970acf8dc39748618aaca6f51fda2555ca1212200d7716e7537c30e73c7b40b822e227f9a20da3c5a485d6306e14b2a50add92ad",
          templateId:
            "c5203dee918350373a993328e345872113bd5f8c8f0f51967014d813e583ae66:Splice.Amulet:Amulet",
          createArgument: {
            dso: "DSO::1220be58c29e65de40bf273be1dc2b266d43a9a002ea5b18955aeef7aac881bb471a",
            owner: account.partyId,
            amount: {
              initialAmount: "3500.0000000000",
              createdAt: { number: "72410" },
              ratePerRound: { rate: "0.0002634363" },
            },
          },
          interfaceViews: [],
          synchronizerId:
            "global-domain::1220be58c29e65de40bf273be1dc2b266d43a9a002ea5b18955aeef7aac881bb471a",
        },
      },
    },
  ],
};

function provider(handlers: Record<string, () => unknown>): {
  provider: ConsoleProvider;
  methods: string[];
} {
  const methods: string[] = [];
  return {
    methods,
    provider: {
      request({ method }) {
        methods.push(method);
        const handle = handlers[method];
        if (!handle) return Promise.reject(new Error(`unexpected ${method}`));
        return Promise.resolve().then(() => handle());
      },
      on: () => undefined,
      removeListener: () => undefined,
    },
  };
}

test("maps Console's network aliases and variants onto the app network", () => {
  assert.equal(consoleNetwork("canton:devnet", "devnet"), "devnet");
  assert.equal(consoleNetwork("canton:da-devnet", "devnet"), "devnet");
  assert.equal(consoleNetwork("CANTON_NETWORK_DEV", "mainnet"), "devnet");
  assert.equal(consoleNetwork("CANTON_NETWORK_TEST", "devnet"), "testnet");
  assert.equal(consoleNetwork("CANTON_NETWORK", "devnet"), "mainnet");
  assert.equal(consoleNetwork(undefined, "devnet"), "devnet");
});

test("native Console detect, connect, balance read, and submit work end-to-end without 403", async () => {
  const sent: Array<{ type: string; fields: Record<string, unknown> }> = [];
  const updateId = `1220${"ef".repeat(32)}`;
  const adapter = new ConsoleCip103Adapter(
    () => null,
    async () => null,
    async (type, fields) => {
      sent.push({ type, fields });
      if (type === "GET_STATUS") {
        return {
          connection: { isConnected: true },
          provider: { id: CONSOLE_EXTENSION_ID, version: "3.0.0", providerType: "browser" },
          network: { networkId: "canton:devnet" },
        };
      }
      if (type === "GET_ACTIVE_ACCOUNT") return account;
      if (type === "GET_ACTIVE_NETWORK") {
        return { id: "CANTON_NETWORK_DEV", networkId: "canton:devnet" };
      }
      if (type === "GET_ACTIVE_CONTRACTS") return consoleDevnetActiveContracts;
      if (type === "EXECUTE_AND_WAIT") {
        return {
          tx: {
            status: "executed",
            commandId: fields.commandId ?? "cmd-native-1",
            payload: { updateId, completionOffset: 6868900 },
          },
        };
      }
      throw new Error(`unexpected ${type}`);
    },
  );

  const detected = await adapter.detectInstalled();
  assert.equal(detected.installed, true);

  const connected = await adapter.connect(context);
  assert.equal(connected.partyId, account.partyId);
  assert.equal(connected.session.network, "devnet");
  assert.equal(
    sent.some((item) => item.type === "CONNECT"),
    false,
  );

  const balance = await fetchAmuletBalanceCc(
    (params) =>
      adapter.ledgerApi(context, session, params) as unknown as Promise<
        Record<string, unknown>
      >,
    account.partyId,
  );
  assert.equal(balance.totalCc, 3500);
  assert.equal(balance.holdings.length, 1);
  assert.equal(
    balance.holdings[0]?.contractId,
    consoleDevnetActiveContracts.items[0].contractEntry.JsActiveContract.contractId,
  );
  // Balance uses GET_ACTIVE_CONTRACTS and never hits LEDGER_AUTH or LEDGER_API (avoiding 403).
  assert.equal(
    sent.some((item) => item.type === "LEDGER_AUTH" || item.type === "LEDGER_API"),
    false,
  );

  const receipt = await adapter.submitTransaction(context, session, {
    signedTx: {
      commandId: "cmd-native-1",
      actAs: [account.partyId],
      synchronizerId: "global-domain::1220be58",
      partyId: "should-be-stripped",
      disclosedContracts: [
        {
          templateId: "#splice-amulet:Splice.AmuletRules:AmuletRules",
          contractId: "00abc",
          createdEventBlob: "blob",
          synchronizerId: "global-domain::1220be58",
          extraField: "stripped",
        },
      ],
      commands: [{ ExerciseCommand: { choice: "TransferFactory_Transfer" } }],
    },
  });
  assert.equal(receipt.updateId, updateId);
  assert.equal(receipt.completionOffset, 6868900);
  const executeCall = sent.find((item) => item.type === "EXECUTE_AND_WAIT");
  assert.ok(executeCall);
  assert.equal("partyId" in executeCall.fields, false);
  assert.equal(executeCall.fields.commandId, "cmd-native-1");
});

test("native Console rejects wrong network (MainNet vs DevNet)", async () => {
  const adapter = new ConsoleCip103Adapter(
    () => null,
    async () => null,
    async (type) => {
      if (type === "GET_STATUS") {
        return { connection: { isConnected: true }, provider: { id: CONSOLE_EXTENSION_ID } };
      }
      if (type === "GET_ACTIVE_ACCOUNT") {
        return { ...account, networkId: "CANTON_NETWORK" };
      }
      if (type === "GET_ACTIVE_NETWORK") {
        return { id: "CANTON_NETWORK", networkId: "canton:mainnet" };
      }
      throw new Error(`unexpected ${type}`);
    },
  );

  await assert.rejects(
    adapter.connect(context),
    /Console Wallet is on canton:da-mainnet, but this app requires canton:da-devnet/,
  );
});

test("native Console connect rejection can be retried and succeeds on the second attempt", async () => {
  let connectAttempts = 0;
  let connected = false;
  const adapter = new ConsoleCip103Adapter(
    () => null,
    async () => null,
    async (type) => {
      if (type === "GET_STATUS") {
        return { connection: { isConnected: connected }, provider: { id: CONSOLE_EXTENSION_ID } };
      }
      if (type === "GET_ACTIVE_ACCOUNT") {
        if (!connected) throw new Error("not connected");
        return account;
      }
      if (type === "GET_ACTIVE_NETWORK") {
        return { id: "CANTON_NETWORK_DEV", networkId: "canton:devnet" };
      }
      if (type === "CONNECT") {
        connectAttempts += 1;
        if (connectAttempts === 1) {
          throw Object.assign(new Error("User rejected the request"), { code: 4001 });
        }
        connected = true;
        return { isConnected: true };
      }
      throw new Error(`unexpected ${type}`);
    },
  );

  await assert.rejects(adapter.connect(context), /Console connection failed/);
  const result = await adapter.connect(context);
  assert.equal(connectAttempts, 2);
  assert.equal(result.partyId, account.partyId);
});

test("native Console transaction rejection preserves code 4001 and allows immediate retry", async () => {
  let attempts = 0;
  const updateId = `1220${"cd".repeat(32)}`;
  const adapter = new ConsoleCip103Adapter(
    () => null,
    async () => null,
    async (type) => {
      if (type === "EXECUTE_AND_WAIT") {
        attempts += 1;
        if (attempts === 1) {
          throw Object.assign(new Error("User rejected the request"), { code: 4001 });
        }
        return {
          tx: {
            status: "executed",
            commandId: "cmd-retry",
            payload: { updateId, completionOffset: 42 },
          },
        };
      }
      throw new Error(`unexpected ${type}`);
    },
  );

  await assert.rejects(
    adapter.submitTransaction(context, session, {
      signedTx: { commandId: "cmd-retry", commands: [{ ExerciseCommand: {} }] },
    }),
    (err: unknown) =>
      err instanceof Error && (err as { code?: unknown }).code === 4001,
  );
  const receipt = await adapter.submitTransaction(context, session, {
    signedTx: { commandId: "cmd-retry", commands: [{ ExerciseCommand: {} }] },
  });
  assert.equal(attempts, 2);
  assert.equal(receipt.updateId, updateId);
});

test("empty Console wallet returns zero balance without error", async () => {
  const adapter = new ConsoleCip103Adapter(
    () => null,
    async () => null,
    async (type) => {
      if (type === "GET_ACTIVE_CONTRACTS") return { items: [] };
      throw new Error(`unexpected ${type}`);
    },
  );

  const balance = await fetchAmuletBalanceCc(
    (params) =>
      adapter.ledgerApi(context, session, params) as unknown as Promise<
        Record<string, unknown>
      >,
    account.partyId,
  );
  assert.equal(balance.totalCc, 0);
  assert.deepEqual(balance.holdings, []);
});

test("LEDGER_API authenticates via LEDGER_AUTH and refreshes token on 403", async () => {
  const calls: Array<{ type: string; fields: Record<string, unknown> }> = [];
  let ledgerCalls = 0;
  const adapter = new ConsoleCip103Adapter(
    () => null,
    async () => null,
    async (type, fields) => {
      calls.push({ type, fields });
      if (type === "GET_ACTIVE_ACCOUNT") return account;
      if (type === "LEDGER_AUTH") {
        return { accessToken: "expired-jwt", refreshToken: "refresh-1" };
      }
      if (type === "LEDGER_REFRESH") {
        return { accessToken: "fresh-jwt", refreshToken: "refresh-2" };
      }
      if (type === "LEDGER_API") {
        ledgerCalls += 1;
        if (ledgerCalls === 1) {
          throw Object.assign(new Error("Request failed with status code 403"), {
            status: 403,
          });
        }
        return { response: '{"completions":[]}' };
      }
      throw new Error(`unexpected ${type}`);
    },
  );

  const result = await adapter.ledgerApi(context, session, {
    requestMethod: "POST",
    resource: "/v2/commands/completions",
    body: { parties: [account.partyId], beginExclusive: 10 },
  });

  assert.equal(result.response, '{"completions":[]}');
  assert.deepEqual(
    calls.map((c) => c.type),
    ["GET_ACTIVE_ACCOUNT", "LEDGER_AUTH", "LEDGER_API", "LEDGER_REFRESH", "LEDGER_API"],
  );
  assert.equal(calls[2]?.fields.accessToken, "expired-jwt");
  assert.equal(calls[4]?.fields.accessToken, "fresh-jwt");
});

test("adopts a Console session the extension already accepted without a second connect", async () => {
  const wallet = provider({
    connect: () => new Promise(() => {}),
    status: () => ({
      isConnected: false,
      connection: { isConnected: true },
      network: { networkId: "canton:devnet" },
    }),
    getPrimaryAccount: () => account,
  });
  const adapter = new ConsoleCip103Adapter(
    () => wallet.provider,
    async () => null,
    async (type) => {
      if (type === "GET_STATUS") throw new Error("native unavailable");
      if (type === "GET_ACTIVE_CONTRACTS") return consoleDevnetActiveContracts;
      return { response: JSON.stringify({ offset: 10 }) };
    },
  );

  const connected = await adapter.connect(context);
  const ledger = await adapter.ledgerApi(context, session, {
    requestMethod: "get",
    resource: "/v2/state/ledger-end",
  });

  assert.equal(connected.partyId, account.partyId);
  assert.equal(connected.session.network, "devnet");
  assert.equal(wallet.methods.includes("connect"), false);
  assert.equal(ledger.response.includes("6868865"), true);
});

test("disconnect leaves Console while a ledger read is still unanswered", async () => {
  let disconnects = 0;
  const wallet = provider({
    status: () => ({
      connection: { isConnected: true },
      network: { networkId: "canton:devnet" },
    }),
    getPrimaryAccount: () => account,
    disconnect: () => {
      disconnects += 1;
      return null;
    },
  });
  const adapter = new ConsoleCip103Adapter(
    () => wallet.provider,
    async () => null,
    (type) => {
      if (type === "GET_STATUS") return Promise.reject(new Error("native unavailable"));
      return new Promise(() => {});
    },
  );
  await adapter.connect(context);
  void adapter.ledgerApi(context, session, {
    requestMethod: "get",
    resource: "/v2/state/ledger-end",
  });

  await Promise.race([
    adapter.disconnect(),
    new Promise((_, reject) => {
      setTimeout(() => reject(new Error("disconnect waited for ledgerApi")), 1_000);
    }),
  ]);
  assert.equal(disconnects, 1);
});

test("an accepted Console approval is caught when connect itself never answers", async () => {
  let approved = false;
  const listeners = new Map<string, Array<(event: unknown) => void>>();
  const wallet = provider({
    connect: () => new Promise(() => {}),
    status: () =>
      approved
        ? { connection: { isConnected: true }, network: { networkId: "canton:devnet" } }
        : { connection: { isConnected: false } },
    getPrimaryAccount: () => {
      if (!approved) throw new Error("not connected");
      return account;
    },
  });
  wallet.provider.on = (event, listener) => {
    const list = listeners.get(event) ?? [];
    list.push(listener);
    listeners.set(event, list);
  };
  wallet.provider.removeListener = (event, listener) => {
    listeners.set(
      event,
      (listeners.get(event) ?? []).filter((item) => item !== listener),
    );
  };
  const adapter = new ConsoleCip103Adapter(
    () => wallet.provider,
    async () => null,
    async () => {
      throw new Error("native unavailable");
    },
  );
  const connecting = adapter.connect(context);
  await new Promise((resolve) => setTimeout(resolve, 20));
  approved = true;
  for (const listener of listeners.get("connected") ?? []) listener({ isConnected: true });

  const connected = await connecting;
  assert.equal(connected.partyId, account.partyId);
  assert.equal(wallet.methods.includes("connect"), true);
});

test("a rejected Console approval can be retried", async () => {
  let attempts = 0;
  const wallet = provider({
    connect: () => {
      attempts += 1;
      if (attempts === 1) {
        throw Object.assign(new Error("User rejected the request"), { code: 4001 });
      }
      return { isConnected: true, isNetworkConnected: true };
    },
    status: () =>
      attempts > 1
        ? { connection: { isConnected: true }, network: { networkId: "canton:devnet" } }
        : { connection: { isConnected: false } },
    getPrimaryAccount: () => {
      if (attempts < 2) throw new Error("not connected");
      return account;
    },
  });
  const adapter = new ConsoleCip103Adapter(
    () => wallet.provider,
    async () => null,
    async () => {
      throw new Error("native unavailable");
    },
  );

  await assert.rejects(adapter.connect(context), /Console connection failed/);
  const connected = await adapter.connect(context);

  assert.equal(attempts, 2);
  assert.equal(connected.partyId, account.partyId);
});

test("restores the same Console party without opening a new approval", async () => {
  const wallet = provider({
    status: () => ({
      connection: { isConnected: true },
      network: { networkId: "canton:da-devnet" },
    }),
    getPrimaryAccount: () => account,
  });
  const adapter = new ConsoleCip103Adapter(
    () => wallet.provider,
    async () => null,
    async () => {
      throw new Error("native unavailable");
    },
  );

  const restored = await adapter.restore(context, {
    sessionId: "session-1",
    walletId: "console",
    partyId: account.partyId,
    network: "devnet",
    createdAt: 1,
    origin: "https://app-testnet.trafficpurchase.cc",
    capabilitiesSnapshot: [],
  } as unknown as PersistedSession);

  assert.equal(restored?.partyId, account.partyId);
  assert.equal(wallet.methods.includes("connect"), false);
});

test("submits a CIP-0103 Console purchase through prepareExecuteAndWait when connected via CIP-0103", async () => {
  const requests: unknown[] = [];
  const wallet = provider({
    status: () => ({
      connection: { isConnected: true },
      network: { networkId: "canton:devnet" },
    }),
    getPrimaryAccount: () => account,
    prepareExecuteAndWait: () => ({
      tx: {
        commandId: "cmd-1",
        payload: { updateId: `1220${"ab".repeat(32)}`, completionOffset: 4 },
      },
    }),
  });
  const original = wallet.provider.request.bind(wallet.provider);
  wallet.provider.request = (args) => {
    requests.push(args);
    return original(args);
  };
  const ledgerMessages: Record<string, unknown>[] = [];
  const adapter = new ConsoleCip103Adapter(
    () => wallet.provider,
    async () => null,
    async (type, fields) => {
      if (type === "GET_STATUS" || type === "GET_ACTIVE_ACCOUNT") {
        throw new Error("native unavailable");
      }
      ledgerMessages.push({ type, ...fields });
      if (type === "LEDGER_AUTH") {
        return { accessToken: "jwt-1", refreshToken: "refresh-1" };
      }
      return { response: '{"ok":true}' };
    },
  );

  await adapter.connect(context);
  const receipt = await adapter.submitTransaction(context, session, {
    signedTx: { commands: [{ ExerciseCommand: {} }] },
  });
  const ledger = await adapter.ledgerApi(context, session, {
    requestMethod: "POST",
    resource: "/v2/commands/completions?limit=1",
    body: { parties: [account.partyId] },
  });

  assert.equal(receipt.updateId?.startsWith("1220"), true);
  assert.equal(receipt.completionOffset, 4);
  assert.equal(ledger.response, '{"ok":true}');
  assert.equal(
    requests.some((req) => (req as { method: string }).method === "prepareExecuteAndWait"),
    true,
  );
  assert.equal(ledgerMessages[0]?.type, "LEDGER_AUTH");
  assert.equal(ledgerMessages[1]?.type, "LEDGER_API");
  assert.equal(ledgerMessages[1]?.requestMethod, "POST");
  assert.equal(ledgerMessages[1]?.accessToken, "jwt-1");
  assert.equal(typeof ledgerMessages[1]?.body, "string");
});

test("uses the Console registry id so the announced native owner is not used", () => {
  assert.equal(new ConsoleCip103Adapter(() => null).walletId, "console");
});

test("connects through the announce channel when Console did not inject a page global", async () => {
  const wallet = provider({
    connect: () => ({ isConnected: true }),
    status: () => ({
      connection: { isConnected: true },
      network: { networkId: "canton:devnet" },
    }),
    getPrimaryAccount: () => account,
  });
  const adapter = new ConsoleCip103Adapter(
    () => null,
    async () => wallet.provider,
    async () => {
      throw new Error("native unavailable");
    },
  );

  const connected = await adapter.connect(context);

  assert.equal(connected.partyId, account.partyId);
  assert.equal(wallet.methods.includes("getPrimaryAccount"), true);
});

test("a second ledger read waits until the first Console request finishes", async () => {
  let inFlight = 0;
  let maxInFlight = 0;
  let releaseFirst: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    releaseFirst = resolve;
  });
  let calls = 0;
  const adapter = new ConsoleCip103Adapter(
    () => null,
    async () => null,
    () => {
      calls += 1;
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      if (calls === 1) {
        return gate.then(() => {
          inFlight -= 1;
          return { response: JSON.stringify({ offset: 1 }) };
        });
      }
      inFlight -= 1;
      return Promise.resolve({ response: JSON.stringify({ offset: 2 }) });
    },
  );
  const ledgerParams = {
    requestMethod: "get" as const,
    resource: "/v2/state/ledger-end",
  };

  const first = adapter.ledgerApi(context, session, ledgerParams);
  const second = adapter.ledgerApi(context, session, ledgerParams);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(maxInFlight, 1);
  releaseFirst();
  assert.equal((await first).response.includes("1"), true);
  assert.equal((await second).response.includes("2"), true);
  assert.equal(maxInFlight, 1);
});

test("Console ledger and active-contract helpers match @console-wallet/dapp-sdk 3.0.0", () => {
  const fields = consoleLedgerFields(
    {
      requestMethod: "post",
      resource: "/v2/state/active-contracts",
      body: { filter: { party: "alice" } },
    },
    "devnet",
    "token",
  );
  assert.equal(fields.requestMethod, "POST");
  assert.equal(fields.body, JSON.stringify({ filter: { party: "alice" } }));
  assert.equal(fields.network, "CANTON_NETWORK_DEV");
  assert.equal(fields.accessToken, "token");

  const end = consoleLedgerFields(
    { requestMethod: "get", resource: "/v2/state/ledger-end" },
    "canton:devnet",
    "jwt",
  );
  assert.equal(end.requestMethod, "GET");
  assert.equal(end.resource, "/v2/state/ledger-end");
  assert.equal(end.body, "");

  const acs = consoleActiveContractsFields(
    {
      eventFormat: {
        filtersByParty: {
          [account.partyId]: {
            cumulative: [
              {
                identifierFilter: {
                  TemplateFilter: { value: { templateId: "Splice.Amulet:Amulet" } },
                },
              },
            ],
          },
        },
      },
    },
    account.partyId,
    "canton:devnet",
  );
  assert.deepEqual(acs, {
    parties: [account.partyId],
    templateIds: [CONSOLE_AMULET_TEMPLATE_ID],
    network: "CANTON_NETWORK_DEV",
  });

  const normalized = normalizeConsoleActiveContracts(consoleDevnetActiveContracts);
  assert.equal(normalized?.maxOffset, 6868865);
  assert.equal(normalized?.activeContracts.length, 1);

  const exec = consoleExecuteFields({
    commandId: "cmd-1",
    actAs: [account.partyId],
    partyId: "ignored",
    commands: [{ ExerciseCommand: {} }],
  });
  assert.deepEqual(exec, {
    commandId: "cmd-1",
    actAs: [account.partyId],
    commands: [{ ExerciseCommand: {} }],
  });
});

test("recognizes Console's extension id and ignores another announced wallet", () => {
  assert.equal(isConsoleAnnouncement(CONSOLE_EXTENSION_ID), true);
  assert.equal(isConsoleAnnouncement("other", "Console Wallet"), true);
  assert.equal(isConsoleAnnouncement("other", "5N Loop"), false);
});

test("uses window.consoleWallet and a canton provider only when it is Console", () => {
  const consoleProvider = {
    id: CONSOLE_EXTENSION_ID,
    request: async () => null,
  };
  const other = { id: "other-wallet", request: async () => null };
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { canton: other, consoleWallet: { provider: consoleProvider } },
  });
  try {
    assert.equal(injectedConsoleProvider(), consoleProvider);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, "window", descriptor);
    else Reflect.deleteProperty(globalThis, "window");
  }
});
