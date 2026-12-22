import { PartyLayerError } from "@partylayer/core";
import { JSON_RPC_ERRORS, RPC_ERRORS } from "@partylayer/provider";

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

export function rpcCodeFromProviderError(error: unknown): number | null {
  const code = errorCode(error);
  if (typeof code === "number") return code;
  if (typeof code === "string") {
    switch (code) {
      case "USER_REJECTED":
        return RPC_ERRORS.USER_REJECTED;
      case "ORIGIN_NOT_ALLOWED":
        return RPC_ERRORS.UNAUTHORIZED;
      case "CAPABILITY_NOT_SUPPORTED":
        return RPC_ERRORS.UNSUPPORTED_METHOD;
      case "SESSION_EXPIRED":
        return RPC_ERRORS.DISCONNECTED;
      case "NETWORK_MISMATCH":
        return RPC_ERRORS.CHAIN_DISCONNECTED;
      case "TRANSACTION_REJECTED":
        return JSON_RPC_ERRORS.TRANSACTION_REJECTED;
      default:
        break;
    }
  }
  const cause = asRecord(error)?.cause;
  if (cause && cause !== error) return rpcCodeFromProviderError(cause);
  return null;
}

export function messageForProviderError(error: unknown): string {
  if (!error || typeof error !== "object") {
    return "The wallet request failed.";
  }

  const record = error as { message?: unknown; code?: unknown };
  const rawMessage =
    typeof record.message === "string" && record.message.trim().length > 0
      ? record.message
      : "";
  const upper = rawMessage.toUpperCase();
  if (
    upper.includes("INACTIVE_CONTRACTS") ||
    upper.includes("LOCAL_VERDICT_INACTIVE_CONTRACTS")
  ) {
    return (
      "The transaction referenced an archived contract (often a stale open mining round or " +
      "spent CC input). Refresh purchase context and submit again within a few seconds."
    );
  }

  if (error instanceof PartyLayerError) {
    switch (error.code) {
      case "USER_REJECTED":
        return "You declined the request in your wallet.";
      case "TRANSACTION_REJECTED":
        return "The transaction was rejected.";
      case "ORIGIN_NOT_ALLOWED":
        return "Not authorized. Connect your wallet and try again.";
      case "CAPABILITY_NOT_SUPPORTED":
        return "This wallet does not support that operation.";
      case "SESSION_EXPIRED":
        return "The wallet is disconnected.";
      case "NETWORK_MISMATCH":
        return "The wallet is not connected to this network.";
      case "POPUP_BLOCKED":
        return "The wallet popup was blocked by your browser. Allow pop-ups and try again.";
      case "TIMEOUT":
        return "Timed out waiting for the wallet to respond. Try again.";
      default:
        break;
    }
  }

  const code = rpcCodeFromProviderError(error);
  switch (code) {
    case RPC_ERRORS.USER_REJECTED:
      return "You declined the request in your wallet.";
    case RPC_ERRORS.UNAUTHORIZED:
      return "Not authorized. Connect your wallet and try again.";
    case RPC_ERRORS.UNSUPPORTED_METHOD:
    case JSON_RPC_ERRORS.METHOD_NOT_FOUND:
    case JSON_RPC_ERRORS.METHOD_NOT_SUPPORTED:
      return "This wallet does not support that operation.";
    case RPC_ERRORS.DISCONNECTED:
      return "The wallet is disconnected.";
    case RPC_ERRORS.CHAIN_DISCONNECTED:
      return "The wallet is not connected to this network.";
    case JSON_RPC_ERRORS.TRANSACTION_REJECTED:
      return "The transaction was rejected.";
    case JSON_RPC_ERRORS.RESOURCE_UNAVAILABLE:
      return "The wallet event channel timed out. Try again.";
    case JSON_RPC_ERRORS.INVALID_INPUT:
      return sanitizeProviderErrorMessage(
        rawMessage || "The wallet rejected the request parameters.",
      );
    default:
      return sanitizeProviderErrorMessage(
        rawMessage || "The wallet request failed.",
      );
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
      : walletId === "vala" ||
          walletId.startsWith("remote:vala-") ||
          walletId.startsWith("remote:dev-vala-")
        ? "Vala"
        : walletId === "console"
          ? "Console"
          : walletId === "send"
            ? "Send"
            : walletId === "nightly"
              ? "Nightly"
              : walletId === "bron"
                ? "Bron"
                : walletId === "cauri"
                  ? "Cauri"
                  : walletId === "walley"
                    ? "Walley"
                    : walletId === "supanova"
                      ? "Supanova"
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

/** Loop maps HTTP 429 on ledger-api to CIP-0103 `-32005`. */
export function isLedgerRateLimitError(error: unknown): boolean {
  if (rpcCodeFromProviderError(error) === JSON_RPC_ERRORS.RATE_LIMIT_EXCEEDED) {
    return true;
  }
  const message =
    error &&
    typeof error === "object" &&
    typeof (error as { message?: unknown }).message === "string"
      ? (error as { message: string }).message
      : "";
  if (/\b429\b/.test(message) || /limit exceeded/i.test(message)) {
    return true;
  }
  const cause =
    error && typeof error === "object" ? (error as { cause?: unknown }).cause : undefined;
  return cause !== undefined && cause !== error ? isLedgerRateLimitError(cause) : false;
}

/**
 * ACS fallbacks exist for request-shape and filter mismatches (including Canton
 * HTTP 400 rejections of unvetted package names or legacy filters). Transport,
 * auth, and rate-limit failures will not succeed on the next filter, and
 * retrying them burns wallet ledger quota.
 */
export function shouldContinueAcsFallback(error: unknown): boolean {
  if (isLedgerRateLimitError(error)) {
    return false;
  }
  if (isUnsupportedWalletOperation(error)) {
    return true;
  }
  const code = rpcCodeFromProviderError(error);
  if (code === JSON_RPC_ERRORS.INVALID_PARAMS) {
    return true;
  }
  const message = collectProviderErrorMessages(error).toLowerCase();
  return (
    /\bhttp\s*400\b/.test(message) ||
    /\bstatus\s*400\b/.test(message) ||
    message.includes("invalid_argument") ||
    message.includes("package_name_not_found") ||
    message.includes("eventformat") ||
    message.includes("active-contracts fields") ||
    message.includes("unexpected active-contracts") ||
    message.includes("deprecated") ||
    message.includes("unknown field") ||
    message.includes("invalid param")
  );
}

/**
 * Transient ledger proxy errors (e.g. Loop MainNet returning HTTP 400 or
 * "Ledger access unavailable" immediately after connect/submit) that often
 * succeed on a single delayed retry. Excludes 429 rate-limit responses so
 * automatic retries never amplify rate limits.
 */
export function isTransientLedgerReadError(error: unknown): boolean {
  if (isLedgerRateLimitError(error)) {
    return false;
  }
  const code = rpcCodeFromProviderError(error);
  if (
    code === RPC_ERRORS.USER_REJECTED ||
    code === RPC_ERRORS.UNAUTHORIZED ||
    code === RPC_ERRORS.DISCONNECTED ||
    code === RPC_ERRORS.CHAIN_DISCONNECTED
  ) {
    return false;
  }
  const message = collectProviderErrorMessages(error).toLowerCase();
  return (
    /\bhttp\s*400\b/.test(message) ||
    message.includes("ledger access unavailable") ||
    message.includes("ledger request failed")
  );
}

/**
 * Ledger API calls in this app handle and display their own errors (balance
 * card / purchase panel) or recover via fallbacks. Only session-fatal errors
 * from `ledgerApi` should surface on the top-level wallet connection banner.
 */
export function isRecoverableLedgerApiError(error: unknown): boolean {
  if (isLedgerReadTimeout(error)) {
    return true;
  }
  if (!error || typeof error !== "object") {
    return false;
  }
  const details = asRecord(asRecord(error)?.details);
  if (details?.phase !== "ledgerApi") {
    return false;
  }
  const code = errorCode(error);
  if (
    code === "SESSION_EXPIRED" ||
    code === "ORIGIN_NOT_ALLOWED" ||
    code === "NETWORK_MISMATCH"
  ) {
    return false;
  }
  const rpcCode = rpcCodeFromProviderError(error);
  if (
    rpcCode === RPC_ERRORS.UNAUTHORIZED ||
    rpcCode === RPC_ERRORS.DISCONNECTED ||
    rpcCode === RPC_ERRORS.CHAIN_DISCONNECTED
  ) {
    return false;
  }
  return true;
}

function collectProviderErrorMessages(error: unknown): string {
  if (!error || typeof error !== "object") {
    return typeof error === "string" ? error : "";
  }
  const message =
    typeof (error as { message?: unknown }).message === "string"
      ? (error as { message: string }).message
      : "";
  const cause = (error as { cause?: unknown }).cause;
  if (cause && cause !== error) {
    return `${message} ${collectProviderErrorMessages(cause)}`.trim();
  }
  return message;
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
  if (
    code === RPC_ERRORS.UNSUPPORTED_METHOD ||
    code === JSON_RPC_ERRORS.METHOD_NOT_FOUND ||
    code === JSON_RPC_ERRORS.METHOD_NOT_SUPPORTED
  ) {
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
