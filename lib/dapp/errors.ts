import {
  errorCodes,
  getMessageFromCode,
  toJsonRpcError,
} from "@canton-network/core-rpc-errors";

export type WalletFailurePhase =
  | "connection"
  | "network readiness"
  | "transaction preparation"
  | "submission";

export type ProviderFailureDiagnostic = {
  walletId: string;
  phase: WalletFailurePhase;
  code?: string | number;
  message: string;
  summary: string;
};

const asRecord = (value: unknown): Record<string, unknown> | null =>
  typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)
    : null;

const errorCode = (error: unknown): string | number | undefined => {
  const code = asRecord(error)?.code;
  return typeof code === "string" || typeof code === "number"
    ? code
    : undefined;
};

/** Keep wallet diagnostics useful without exposing parties, contracts, tokens, or blobs. */
export function sanitizeProviderErrorMessage(message: string): string {
  const withoutSensitiveUrls = message.replace(
    /https?:\/\/[^\s"'<>]+/gi,
    (value) => {
      try {
        const url = new URL(value);
        return `${url.origin}${url.pathname}`;
      } catch {
        return "[wallet URL]";
      }
    },
  );
  return withoutSensitiveUrls
    .replace(
      /\b[A-Za-z0-9][A-Za-z0-9._-]{0,80}::(?:1220)?[a-fA-F0-9]{32,}\b/g,
      "[party]",
    )
    .replace(/\b00[a-fA-F0-9]{64,}\b/g, "[contract]")
    .replace(/\b1220[a-fA-F0-9]{32,}\b/g, "[ledger id]")
    .replace(/\b(?:eyJ|Cg)[A-Za-z0-9+/_=-]{120,}\b/g, "[encoded data]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 320);
}

/** Normalize wallet / SDK failures to a CIP-0103 `JsonRpcError` when possible. */
export function normalizeProviderError(error: unknown) {
  return toJsonRpcError(error);
}

export function rpcCodeFromProviderError(error: unknown): number | null {
  try {
    return normalizeProviderError(error).code;
  } catch {
    return null;
  }
}

export function messageForProviderError(error: unknown): string {
  if (!error || typeof error !== "object") {
    return "The wallet request failed.";
  }
  try {
    const normalized = normalizeProviderError(error);
    const code = normalized.code;
    const fallback =
      typeof normalized.message === "string" && normalized.message.length > 0
        ? normalized.message
        : getMessageFromCode(code);

    const upper = fallback.toUpperCase();
    if (
      upper.includes("INACTIVE_CONTRACTS") ||
      upper.includes("LOCAL_VERDICT_INACTIVE_CONTRACTS")
    ) {
      return (
        "The transaction referenced an archived contract (often a stale open mining round or " +
        "spent CC input). Refresh purchase context and submit again within a few seconds."
      );
    }

    switch (code) {
      case errorCodes.provider.userRejectedRequest:
        return "You declined the request in your wallet.";
      case errorCodes.provider.unauthorized:
        return "Not authorized. Connect your wallet and try again.";
      case errorCodes.provider.unsupportedMethod:
        return "This wallet does not support that operation.";
      case errorCodes.provider.disconnected:
        return "The wallet is disconnected.";
      case errorCodes.provider.chainDisconnected:
        return "The wallet is not connected to this network.";
      case errorCodes.rpc.transactionRejected:
        return "The transaction was rejected.";
      case errorCodes.rpc.resourceUnavailable:
        return "The wallet event channel timed out. Try again.";
      case errorCodes.rpc.invalidInput:
        return sanitizeProviderErrorMessage(
          fallback || "The wallet rejected the request parameters.",
        );
      default:
        return sanitizeProviderErrorMessage(
          fallback || "The wallet request failed.",
        );
    }
  } catch {
    const record = error as { message?: string };
    const message =
      typeof record.message === "string" && record.message.length > 0
        ? record.message
        : "The wallet request failed.";
    return sanitizeProviderErrorMessage(message);
  }
}

const phaseFromValue = (
  value: unknown,
  fallback: WalletFailurePhase,
): WalletFailurePhase => {
  if (value === "connect" || value === "restore") return "connection";
  if (value === "ledgerApi") return "network readiness";
  if (value === "prepareExecute" || value === "prepareExecuteAndWait") {
    return "transaction preparation";
  }
  if (value === "submitTransaction" || value === "signTransaction") {
    return "submission";
  }
  return fallback;
};

export function phaseFromProviderError(
  error: unknown,
  fallback: WalletFailurePhase,
): WalletFailurePhase {
  const details = asRecord(asRecord(error)?.details);
  return phaseFromValue(details?.phase, fallback);
}

export function providerFailureDiagnostic(
  walletId: string,
  phase: WalletFailurePhase,
  error: unknown,
): ProviderFailureDiagnostic {
  const resolvedPhase = phaseFromProviderError(error, phase);
  const message = messageForProviderError(error);
  const code = errorCode(error);
  const walletName =
    walletId === "loop"
      ? "Loop"
      : walletId === "vala"
        ? "Vala"
        : walletId === "console"
          ? "Console"
          : walletId === "send"
            ? "Send"
            : walletId === "nightly"
              ? "Nightly"
              : walletId === "bron"
                ? "Bron"
                : "Wallet";
  const codeLabel = code === undefined ? "" : ` (${String(code)})`;
  return {
    walletId,
    phase: resolvedPhase,
    code,
    message,
    summary: `${walletName} ${resolvedPhase} failed${codeLabel}: ${message}`,
  };
}

export function wrapProviderFailure(
  walletId: string,
  phase: WalletFailurePhase,
  error: unknown,
): Error {
  const diagnostic = providerFailureDiagnostic(walletId, phase, error);
  const wrapped = new Error(diagnostic.summary, { cause: error });
  if (diagnostic.code !== undefined) {
    Object.assign(wrapped, { code: diagnostic.code });
  }
  return wrapped;
}

export function messageForTxFailure(reason?: string): string {
  if (reason?.trim()) {
    return reason;
  }
  return "The transaction failed in your wallet.";
}

/** A ledger read timing out is not a stuck wallet session. */
export function isLedgerReadTimeout(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const details = (error as { details?: { operation?: unknown } }).details;
  if (details?.operation === "ledgerApi") return true;
  const message = (error as { message?: unknown }).message;
  return (
    typeof message === "string" &&
    /ledgerApi/i.test(message) &&
    /timed out/i.test(message)
  );
}

export function isUnsupportedWalletOperation(error: unknown): boolean {
  const code = rpcCodeFromProviderError(error);
  if (code === errorCodes.provider.unsupportedMethod) {
    return true;
  }
  if (!error || typeof error !== "object") {
    return false;
  }
  const message =
    typeof (error as { message?: string }).message === "string"
      ? (error as { message: string }).message.toLowerCase()
      : "";
  return (
    message.includes("unsupported") ||
    message.includes("not support") ||
    message.includes("unknown choice") ||
    message.includes("transferfactory")
  );
}
