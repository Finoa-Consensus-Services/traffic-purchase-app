import assert from "node:assert/strict";
import test from "node:test";
import {
  toPartyId,
  toSessionId,
  toWalletId,
  type Session,
} from "@partylayer/core";
import {
  createWalletLedgerReader,
  type WalletLedgerClient,
} from "@partylayer/sdk";

const UPDATE_ID =
  "1220be58c29e65de40bf273be1dc2b266d43a9a002ea5b18955aeef7aac881bb471a";

function makeSession(overrides: Partial<Session> = {}): Session {
  return {
    sessionId: toSessionId("sess-1"),
    walletId: toWalletId("loop"),
    partyId: toPartyId("alice::1220abcd"),
    network: "devnet",
    origin: "https://devnet.trafficpurchase.cc",
    createdAt: Date.now(),
    expiresAt: Date.now() + 60_000,
    capabilitiesSnapshot: ["connect", "signTransaction", "submitTransaction", "ledgerApi"],
    ...overrides,
  };
}

function makeClient(
  ledgerHandler: (params: {
    requestMethod: string;
    resource: string;
    body?: unknown;
    query?: Record<string, string | number>;
  }) => Promise<unknown>,
  session: Session = makeSession(),
): WalletLedgerClient {
  return {
    getActiveSession: async () => session,
    asProvider: () => ({
      request: async <T = unknown>(args: { method: string; params?: unknown }) => {
        if (args.method === "ledgerApi") {
          return (await ledgerHandler(
            args.params as {
              requestMethod: string;
              resource: string;
              body?: unknown;
              query?: Record<string, string | number>;
            },
          )) as T;
        }
        throw new Error(`Unexpected provider method: ${args.method}`);
      },
    }),
  };
}

test("createWalletLedgerReader.readLedgerEnd reads offset from CIP-0103 envelope", async () => {
  const client = makeClient(async (params) => {
    assert.equal(params.resource, "/v2/state/ledger-end");
    return { response: JSON.stringify({ offset: 77 }) };
  });

  const reader = createWalletLedgerReader(client, { networkId: "canton:da-devnet" });
  assert.equal(await reader.readLedgerEnd(), 77);
});

test("createWalletLedgerReader.confirmTransaction confirms via update-by-id and rejects older offsets", async () => {
  const client = makeClient(async (params) => {
    assert.equal(params.resource, "/v2/updates/update-by-id");
    return {
      response: JSON.stringify({
        update: {
          Transaction: {
            value: {
              updateId: UPDATE_ID,
              commandId: "cmd-confirm-1",
              offset: 80,
              events: [],
            },
          },
        },
      }),
    };
  });

  const reader = createWalletLedgerReader(client, { networkId: "canton:da-devnet" });
  const confirmed = await reader.confirmTransaction({
    transaction: {
      walletId: "loop",
      partyId: "alice::1220abcd",
      networkId: "canton:da-devnet",
      commandId: "cmd-confirm-1",
      beginExclusive: 77,
      receipt: {
        submittedAt: Date.now(),
        commandId: "cmd-confirm-1",
        updateId: UPDATE_ID,
      },
    },
  });
  assert.deepEqual(confirmed, { status: "confirmed", updateId: UPDATE_ID });

  // An update at or before beginExclusive must not confirm the submission.
  const stale = await reader.confirmTransaction({
    transaction: {
      walletId: "loop",
      partyId: "alice::1220abcd",
      networkId: "canton:da-devnet",
      commandId: "cmd-confirm-1",
      beginExclusive: 80,
      receipt: {
        submittedAt: Date.now(),
        commandId: "cmd-confirm-1",
        updateId: UPDATE_ID,
      },
    },
  });
  assert.equal(stale.status, "unknown");
});

test("createWalletLedgerReader.resolveCommand follows OffsetCheckpoint cursors with clean resource path", async () => {
  const seenOffsets: number[] = [];
  const client = makeClient(async (params) => {
    if (params.resource === "/v2/state/ledger-end") {
      return { response: JSON.stringify({ offset: 120 }) };
    }
    // Regression guard: resource must never carry a query string.
    assert.equal(params.resource, "/v2/commands/completions");
    assert.equal(params.resource.includes("?"), false);
    assert.equal(params.query?.limit, 100);
    assert.equal(params.query?.stream_idle_timeout_ms, 500);

    const body = params.body as { beginExclusive: number };
    seenOffsets.push(body.beginExclusive);

    if (body.beginExclusive === 100) {
      return {
        response: JSON.stringify([
          { completionResponse: { OffsetCheckpoint: { value: { offset: 110 } } } },
        ]),
      };
    }
    return {
      response: JSON.stringify([
        {
          completionResponse: {
            Completion: {
              value: {
                commandId: "cmd-paged-1",
                updateId: UPDATE_ID,
                offset: 115,
                status: { code: 0 },
              },
            },
          },
        },
      ]),
    };
  });

  const reader = createWalletLedgerReader(client, { networkId: "canton:da-devnet" });
  const resolution = await reader.resolveCommand({
    commandId: "cmd-paged-1",
    beginExclusive: 100,
  });
  assert.deepEqual(seenOffsets, [100, 110]);
  assert.equal(resolution.status, "committed");
  if (resolution.status === "committed") {
    assert.equal(resolution.updateId, UPDATE_ID);
    assert.equal(resolution.offset, 115);
  }
});
