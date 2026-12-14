import assert from "node:assert/strict";
import test from "node:test";
import type { OfficialProvider } from "@partylayer/core";
import {
  alignValaExecuteResult,
  ledgerApiArgsForVala,
  wrapValaProviderForPartyLayer,
} from "./vala-partylayer-provider";

function providerReturning(
  resultFor: (method: string) => unknown,
  onRequest?: (method: string) => void,
): OfficialProvider {
  return {
    request(args) {
      onRequest?.(args.method);
      return Promise.resolve(resultFor(args.method));
    },
    on: () => undefined,
    emit: () => false,
    removeListener: () => undefined,
  };
}

test("restores the completions query PartyLayer drops before calling Vala", () => {
  assert.deepEqual(
    ledgerApiArgsForVala({
      method: "ledgerApi",
      params: {
        requestMethod: "post",
        resource: "/v2/commands/completions",
        body: { parties: ["alice::party"], beginExclusive: 10 },
      },
    }),
    {
      method: "ledgerApi",
      params: {
        requestMethod: "post",
        resource: "/v2/commands/completions",
        body: { parties: ["alice::party"], beginExclusive: 10 },
        query: { limit: "100", stream_idle_timeout_ms: "500" },
      },
    },
  );
});

test("leaves other Vala ledger requests and explicit queries untouched", () => {
  const ledgerEnd = {
    method: "ledgerApi",
    params: { requestMethod: "get", resource: "/v2/state/ledger-end" },
  };
  assert.equal(ledgerApiArgsForVala(ledgerEnd), ledgerEnd);
  const explicit = {
    method: "ledgerApi",
    params: {
      requestMethod: "post",
      resource: "/v2/commands/completions",
      query: { limit: "5" },
    },
  };
  assert.equal(ledgerApiArgsForVala(explicit), explicit);
});

test("the Vala PartyLayer wrapper sends the completions query to the wallet", async () => {
  const requests: unknown[] = [];
  const provider = wrapValaProviderForPartyLayer({
    request(args) {
      requests.push(args);
      return Promise.resolve([]);
    },
    on: () => undefined,
    emit: () => false,
    removeListener: () => undefined,
  } as OfficialProvider);

  await provider.request({
    method: "ledgerApi",
    params: { requestMethod: "post", resource: "/v2/commands/completions", body: {} },
  });

  assert.deepEqual(requests, [
    {
      method: "ledgerApi",
      params: {
        requestMethod: "post",
        resource: "/v2/commands/completions",
        body: {},
        query: { limit: "100", stream_idle_timeout_ms: "500" },
      },
    },
  ]);
});

test("accepts Vala's false connect acknowledgement for PartyLayer", async () => {
  const provider = wrapValaProviderForPartyLayer(
    providerReturning((method) =>
      method === "connect"
        ? { isConnected: false, reason: "pending status refresh" }
        : { connection: { isConnected: false } },
    ),
  );

  assert.deepEqual(await provider.request({ method: "connect" }), {
    isConnected: true,
    reason: "pending status refresh",
  });
  assert.deepEqual(await provider.request({ method: "status" }), {
    connection: { isConnected: false },
  });
});

test("calls Vala connect synchronously so the login popup keeps its click gesture", async () => {
  let called = false;
  const provider = wrapValaProviderForPartyLayer(
    providerReturning(
      () => false,
      () => {
        called = true;
      },
    ),
  );

  const connection = provider.request({ method: "connect" });
  assert.equal(called, true);
  assert.deepEqual(await connection, { isConnected: true });
});

test("closing the Vala login window terminates the connection and allows retry", async () => {
  let resolveFirst: (value: unknown) => void = () => {};
  const firstConnection = new Promise<unknown>((resolve) => {
    resolveFirst = resolve;
  });
  let attempts = 0;
  let connection = { cancelled: false };
  const provider = wrapValaProviderForPartyLayer(
    providerReturning(() => {
      attempts += 1;
      return attempts === 1 ? firstConnection : false;
    }),
    {
      activeConnection: () => connection,
      closePollMs: 1,
    },
  );

  const abandoned = provider.request({ method: "connect" });
  connection.cancelled = true;
  await assert.rejects(abandoned, (error: unknown) => {
    assert.ok(error instanceof Error);
    assert.match(error.message, /login window was closed/i);
    assert.equal((error as Error & { code?: number }).code, 4001);
    return true;
  });

  connection = { cancelled: false };
  assert.deepEqual(await provider.request({ method: "connect" }), {
    isConnected: true,
  });
  resolveFirst(false);
});

test("a Vala window that closes after authentication can still finish connecting", async () => {
  let resolveConnection: (value: unknown) => void = () => {};
  const response = new Promise<unknown>((resolve) => {
    resolveConnection = resolve;
  });
  let closed = false;
  const authenticated = true;
  const provider = wrapValaProviderForPartyLayer(
    providerReturning(() => response),
    {
      activeConnection: () => ({
        get cancelled() {
          return closed && !authenticated;
        },
      }),
      closePollMs: 1,
    },
  );

  const connection = provider.request({ method: "connect" });
  closed = true;
  resolveConnection(false);
  assert.deepEqual(await connection, { isConnected: true });
});

test("aligns Vala's server-assigned commandId when a real ledger updateId is returned", async () => {
  const updateId =
    "1220e51cf660776305cc962ea66e1248324889af884e1ab278bab4aafd838d9adec7";
  let attempts = 0;
  const provider = wrapValaProviderForPartyLayer({
    request(args) {
      if (args.method === "prepareExecuteAndWait") {
        attempts += 1;
        if (attempts === 1) {
          return Promise.reject(
            Object.assign(new Error("The Vala popup was closed"), { code: 4001 }),
          );
        }
        return Promise.resolve({
          tx: {
            commandId: "vala-server-generated-id",
            payload: { updateId },
          },
        });
      }
      return Promise.resolve(null);
    },
    on: () => undefined,
    emit: () => false,
    removeListener: () => undefined,
  } as OfficialProvider);

  await assert.rejects(
    provider.request({
      method: "prepareExecuteAndWait",
      params: { commandId: "client-uuid-1", commands: [] },
    }),
    /popup was closed/i,
  );

  const second = await provider.request({
    method: "prepareExecuteAndWait",
    params: { commandId: "client-uuid-2", commands: [] },
  });
  assert.deepEqual(second, {
    tx: {
      commandId: "client-uuid-2",
      payload: { updateId },
    },
  });
});

test("alignValaExecuteResult leaves mismatched commandId untouched without a real ledger updateId", () => {
  const unconfirmed = {
    tx: {
      commandId: "vala-server-generated-id",
      payload: { updateId: "not-a-ledger-update-id" },
    },
  };
  assert.equal(
    alignValaExecuteResult(unconfirmed, { commandId: "client-uuid-1" }),
    unconfirmed,
  );
});
