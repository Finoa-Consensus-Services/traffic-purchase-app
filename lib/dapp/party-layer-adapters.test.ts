import assert from "node:assert/strict";
import test from "node:test";
import type { OfficialProvider } from "@partylayer/core";
import { wrapValaProviderForPartyLayer } from "./vala-partylayer-provider";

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
