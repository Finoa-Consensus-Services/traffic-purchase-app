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
