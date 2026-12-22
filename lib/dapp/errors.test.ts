import assert from "node:assert/strict";
import test from "node:test";
import {
  CapabilityNotSupportedError,
  PopupBlockedError,
  SessionExpiredError,
  TransactionRejectedError,
  UserRejectedError,
} from "@partylayer/core";
import { JSON_RPC_ERRORS, ProviderRpcError, RPC_ERRORS } from "@partylayer/provider";
import {
  isLedgerRateLimitError,
  isLedgerReadTimeout,
  isRecoverableLedgerApiError,
  isTransientLedgerReadError,
  isUnsupportedWalletOperation,
  shouldContinueAcsFallback,
  messageForProviderError,
  messageForTxFailure,
  providerFailureDiagnostic,
  rpcCodeFromProviderError,
  sanitizeProviderErrorMessage,
} from "./errors";

test("messageForProviderError maps CIP-103 and PartyLayer user rejection", () => {
  const rpcErr = new ProviderRpcError("User said no", RPC_ERRORS.USER_REJECTED);
  assert.equal(
    messageForProviderError(rpcErr),
    "You declined the request in your wallet.",
  );
  assert.equal(rpcCodeFromProviderError(rpcErr), RPC_ERRORS.USER_REJECTED);

  const plErr = new UserRejectedError("submitTransaction");
  assert.equal(
    messageForProviderError(plErr),
    "You declined the request in your wallet.",
  );
  assert.equal(rpcCodeFromProviderError(plErr), RPC_ERRORS.USER_REJECTED);
});

test("messageForProviderError maps inactive contracts and standard CIP-103 / PartyLayer codes", () => {
  assert.match(
    messageForProviderError(new Error("LOCAL_VERDICT_INACTIVE_CONTRACTS: cid-1")),
    /archived contract/,
  );
  assert.equal(
    messageForProviderError(new ProviderRpcError("denied", RPC_ERRORS.UNAUTHORIZED)),
    "Not authorized. Connect your wallet and try again.",
  );
  assert.equal(
    messageForProviderError(new ProviderRpcError("nope", RPC_ERRORS.UNSUPPORTED_METHOD)),
    "This wallet does not support that operation.",
  );
  assert.equal(
    messageForProviderError(new CapabilityNotSupportedError("loop", "ledgerApi")),
    "This wallet does not support that operation.",
  );
  assert.equal(
    messageForProviderError(new ProviderRpcError("gone", RPC_ERRORS.DISCONNECTED)),
    "The wallet is disconnected.",
  );
  assert.equal(
    messageForProviderError(new SessionExpiredError("s-1")),
    "The wallet is disconnected.",
  );
  assert.equal(
    messageForProviderError(new ProviderRpcError("off", RPC_ERRORS.CHAIN_DISCONNECTED)),
    "The wallet is not connected to this network.",
  );
  assert.equal(
    messageForProviderError(
      new ProviderRpcError("bad tx", JSON_RPC_ERRORS.TRANSACTION_REJECTED),
    ),
    "The transaction was rejected.",
  );
  assert.equal(
    messageForProviderError(new TransactionRejectedError("bad tx")),
    "The transaction was rejected.",
  );
  assert.equal(
    messageForProviderError(
      new ProviderRpcError("timeout", JSON_RPC_ERRORS.RESOURCE_UNAVAILABLE),
    ),
    "The wallet event channel timed out. Try again.",
  );
  assert.match(
    messageForProviderError(new PopupBlockedError("connect")),
    /popup was blocked/i,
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
  const err = new ProviderRpcError(
    "prepareExecute not available",
    RPC_ERRORS.UNSUPPORTED_METHOD,
  );
  assert.equal(isUnsupportedWalletOperation(err), true);
  assert.equal(isUnsupportedWalletOperation(new Error("Unknown choice on factory")), true);
  assert.equal(isUnsupportedWalletOperation(new Error("TransferFactory not registered")), true);
  assert.equal(isUnsupportedWalletOperation(new Error("Wallet does not support this")), true);
  assert.equal(
    isUnsupportedWalletOperation(new ProviderRpcError("no", RPC_ERRORS.USER_REJECTED)),
    false,
  );
  assert.equal(isUnsupportedWalletOperation(null), false);
});

test("ledger ACS fallbacks stop on Loop rate limits and continue on format/HTTP 400 errors", () => {
  const rateLimit = Object.assign(new Error("Ledger access unavailable"), {
    code: "TRANSPORT_ERROR",
    cause: Object.assign(new Error("Ledger access unavailable"), { code: -32005 }),
  });
  const http400 = Object.assign(new Error("Ledger returned HTTP 400"), {
    code: "TRANSPORT_ERROR",
  });
  assert.equal(isLedgerRateLimitError(rateLimit), true);
  assert.equal(shouldContinueAcsFallback(rateLimit), false);
  assert.equal(shouldContinueAcsFallback(http400), true);
  assert.equal(shouldContinueAcsFallback(new Error("PACKAGE_NAME_NOT_FOUND")), true);
  assert.equal(shouldContinueAcsFallback(new Error("eventFormat required")), true);
  assert.equal(
    shouldContinueAcsFallback(new Error("Unexpected active-contracts fields")),
    true,
  );
  assert.equal(
    shouldContinueAcsFallback(new Error("Ledger access unavailable")),
    false,
  );
});

test("transient ledger read retry excludes rate limits and session failures", () => {
  const http400 = Object.assign(new Error("Ledger returned HTTP 400"), {
    code: "TRANSPORT_ERROR",
  });
  const unavailable = Object.assign(new Error("Ledger access unavailable"), {
    code: "TRANSPORT_ERROR",
    cause: Object.assign(new Error("Ledger access unavailable"), { code: -32002 }),
  });
  const rateLimit = Object.assign(new Error("Ledger access unavailable"), {
    code: "TRANSPORT_ERROR",
    cause: Object.assign(new Error("Ledger access unavailable"), { code: -32005 }),
  });
  const disconnected = new ProviderRpcError("gone", RPC_ERRORS.DISCONNECTED);

  assert.equal(isTransientLedgerReadError(http400), true);
  assert.equal(isTransientLedgerReadError(unavailable), true);
  assert.equal(isTransientLedgerReadError(rateLimit), false);
  assert.equal(isTransientLedgerReadError(disconnected), false);
});

test("recoverable ledgerApi errors do not poison the top-level wallet banner", () => {
  const ledgerTransport = Object.assign(new Error("Ledger returned HTTP 400"), {
    code: "TRANSPORT_ERROR",
    details: { phase: "ledgerApi", walletId: "loop" },
  });
  const ledgerExpired = Object.assign(new SessionExpiredError("s-1"), {
    details: { phase: "ledgerApi", walletId: "loop" },
  });
  const submitTransport = Object.assign(new Error("Submission failed"), {
    code: "TRANSPORT_ERROR",
    details: { phase: "submitTransaction", walletId: "loop" },
  });

  assert.equal(isRecoverableLedgerApiError(ledgerTransport), true);
  assert.equal(isRecoverableLedgerApiError(ledgerExpired), false);
  assert.equal(isRecoverableLedgerApiError(submitTransport), false);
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
    ["cauri", "Cauri"],
    ["walley", "Walley"],
    ["supanova", "Supanova"],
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
