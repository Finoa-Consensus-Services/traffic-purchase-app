import assert from "node:assert/strict";
import test from "node:test";
import { errorCodes, providerErrors, rpcErrors } from "@canton-network/core-rpc-errors";
import {
  isLedgerReadTimeout,
  isUnsupportedWalletOperation,
  messageForProviderError,
  messageForTxFailure,
  providerFailureDiagnostic,
  rpcCodeFromProviderError,
  sanitizeProviderErrorMessage,
} from "./errors";

test("messageForProviderError maps CIP-103 userRejectedRequest", () => {
  const err = providerErrors.userRejectedRequest("User said no");
  assert.equal(
    messageForProviderError(err),
    "You declined the request in your wallet.",
  );
  assert.equal(rpcCodeFromProviderError(err), errorCodes.provider.userRejectedRequest);
});

test("messageForProviderError maps inactive contracts and standard CIP-103 / RPC codes", () => {
  assert.match(
    messageForProviderError(new Error("LOCAL_VERDICT_INACTIVE_CONTRACTS: cid-1")),
    /archived contract/,
  );
  assert.equal(
    messageForProviderError(providerErrors.unauthorized("denied")),
    "Not authorized. Connect your wallet and try again.",
  );
  assert.equal(
    messageForProviderError(providerErrors.unsupportedMethod("nope")),
    "This wallet does not support that operation.",
  );
  assert.equal(
    messageForProviderError(providerErrors.disconnected("gone")),
    "The wallet is disconnected.",
  );
  assert.equal(
    messageForProviderError(providerErrors.chainDisconnected("off")),
    "The wallet is not connected to this network.",
  );
  assert.equal(
    messageForProviderError(rpcErrors.transactionRejected("bad tx")),
    "The transaction was rejected.",
  );
  assert.equal(
    messageForProviderError(rpcErrors.resourceUnavailable("timeout")),
    "The wallet event channel timed out. Try again.",
  );
  assert.equal(messageForProviderError("string-error"), "The wallet request failed.");
  assert.equal(messageForProviderError(null), "The wallet request failed.");
});

test("messageForTxFailure returns trimmed reason or default copy", () => {
  assert.equal(messageForTxFailure("Rejected by ledger"), "Rejected by ledger");
  assert.equal(messageForTxFailure("   "), "The transaction failed in your wallet.");
  assert.equal(messageForTxFailure(), "The transaction failed in your wallet.");
});

test("a ledgerApi timeout is not a stuck wallet session", () => {
  assert.equal(
    isLedgerReadTimeout(
      Object.assign(new Error('Operation "ledgerApi" timed out after 30000ms'), {
        details: { operation: "ledgerApi", timeoutMs: 30000 },
      }),
    ),
    true,
  );
  assert.equal(isLedgerReadTimeout(new Error("Console Wallet did not answer.")), false);
});

test("isUnsupportedWalletOperation detects unsupportedMethod code and message keywords", () => {
  const err = providerErrors.unsupportedMethod("prepareExecute not available");
  assert.equal(isUnsupportedWalletOperation(err), true);
  assert.equal(isUnsupportedWalletOperation(new Error("Unknown choice on factory")), true);
  assert.equal(isUnsupportedWalletOperation(new Error("TransferFactory not registered")), true);
  assert.equal(isUnsupportedWalletOperation(new Error("Wallet does not support this")), true);
  assert.equal(isUnsupportedWalletOperation(providerErrors.userRejectedRequest("no")), false);
  assert.equal(isUnsupportedWalletOperation(null), false);
});

test("provider diagnostics identify the wallet phase and redact ledger identifiers", () => {
  const error = Object.assign(
    new Error(
      "Could not prepare 00abcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdef " +
        "for alice::1220abcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcd",
    ),
    {
      code: "TRANSPORT_ERROR",
      details: { phase: "submitTransaction", walletId: "loop" },
    },
  );

  const diagnostic = providerFailureDiagnostic(
    "loop",
    "transaction preparation",
    error,
  );

  assert.equal(diagnostic.code, "TRANSPORT_ERROR");
  assert.equal(diagnostic.phase, "submission");
  assert.match(diagnostic.summary, /^Loop submission failed \(TRANSPORT_ERROR\):/);
  assert.doesNotMatch(diagnostic.summary, /alice::|00abcdef/);
});

test("provider diagnostics name each supported wallet", () => {
  for (const [walletId, name] of [
    ["console", "Console"],
    ["send", "Send"],
    ["nightly", "Nightly"],
    ["bron", "Bron"],
    ["vala", "Vala"],
  ] as const) {
    const diagnostic = providerFailureDiagnostic(
      walletId,
      "network readiness",
      new Error("ledger request failed"),
    );
    assert.match(diagnostic.summary, new RegExp(`^${name} network readiness failed:`));
  }
});

test("provider diagnostics remove URL credentials and encoded payloads", () => {
  const encoded = `Cg${"A".repeat(180)}`;
  const sanitized = sanitizeProviderErrorMessage(
    `Request https://wallet.example/approve?token=secret failed with ${encoded}`,
  );

  assert.equal(
    sanitized,
    "Request https://wallet.example/approve failed with [encoded data]",
  );
});
