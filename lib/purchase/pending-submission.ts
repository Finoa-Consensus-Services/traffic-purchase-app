import type { PurchaseConfirmationRequest } from "@/lib/purchase/wait-for-purchase-confirmation";

export const PENDING_SUBMISSION_KEY = "traffic-purchase-pending";
/** Keep looking briefly after the transfer's own executeBefore deadline. */
export const PENDING_EXECUTE_GRACE_MS = 2 * 60 * 1000;
/** Legacy purchases have no executeBefore, so they cannot block a retry forever. */
export const PENDING_LEGACY_TTL_MS = 24 * 60 * 60 * 1000;

export type PendingSubmissionPath = "token-standard" | "legacy";

export type PendingSubmission = {
  commandId: string;
  partyId: string;
  userId?: string;
  beginExclusive: number;
  path: PendingSubmissionPath;
  pathLabel: string;
  memberId: string;
  requestedBytes: number;
  ccAmount: number;
  confirmation: PurchaseConfirmationRequest | null;
  executeBefore: string | null;
  createdAt: string;
};

type PendingStorage = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

const PATHS = new Set<PendingSubmissionPath>(["token-standard", "legacy"]);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isConfirmation = (value: unknown): value is PurchaseConfirmationRequest => {
  if (!isRecord(value)) return false;
  return (
    typeof value.senderPartyId === "string" &&
    value.senderPartyId.length > 0 &&
    typeof value.receiverPartyId === "string" &&
    value.receiverPartyId.length > 0 &&
    typeof value.amount === "string" &&
    value.amount.length > 0 &&
    typeof value.memo === "string" &&
    value.memo.startsWith("splice/memo:") &&
    Array.isArray(value.inputHoldingCids) &&
    value.inputHoldingCids.every((item) => typeof item === "string" && item.length > 0) &&
    typeof value.submittedAfter === "string" &&
    Number.isFinite(Date.parse(value.submittedAfter))
  );
};

const browserStorage = (): PendingStorage | null => {
  if (typeof localStorage === "undefined") return null;
  return localStorage;
};

/** Read executeBefore from the Token Standard transfer the wallet is about to sign. */
export function executeBeforeFromPrepare(params: { commands?: unknown }): string | null {
  const visit = (value: unknown): string | null => {
    if (!isRecord(value)) {
      if (!Array.isArray(value)) return null;
      for (const item of value) {
        const found = visit(item);
        if (found) return found;
      }
      return null;
    }
    if (typeof value.executeBefore === "string" && Number.isFinite(Date.parse(value.executeBefore))) {
      return value.executeBefore;
    }
    for (const child of Object.values(value)) {
      const found = visit(child);
      if (found) return found;
    }
    return null;
  };
  return visit(params.commands);
}

export function pendingSubmissionExpired(
  record: PendingSubmission,
  now = Date.now(),
): boolean {
  const executeBefore = record.executeBefore ? Date.parse(record.executeBefore) : Number.NaN;
  if (Number.isFinite(executeBefore)) {
    return now > executeBefore + PENDING_EXECUTE_GRACE_MS;
  }
  const createdAt = Date.parse(record.createdAt);
  if (!Number.isFinite(createdAt)) return true;
  return now > createdAt + PENDING_LEGACY_TTL_MS;
}

export function readPendingSubmission(storage: PendingStorage | null): PendingSubmission | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(PENDING_SUBMISSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!isRecord(parsed)) return null;
    if (typeof parsed.commandId !== "string" || parsed.commandId.length === 0) return null;
    if (typeof parsed.partyId !== "string" || parsed.partyId.length === 0) return null;
    if (parsed.userId !== undefined && typeof parsed.userId !== "string") return null;
    if (typeof parsed.beginExclusive !== "number" || !Number.isFinite(parsed.beginExclusive)) return null;
    if (!PATHS.has(parsed.path as PendingSubmissionPath)) return null;
    if (typeof parsed.pathLabel !== "string") return null;
    if (typeof parsed.memberId !== "string" || parsed.memberId.length === 0) return null;
    if (typeof parsed.requestedBytes !== "number" || !Number.isFinite(parsed.requestedBytes)) return null;
    if (typeof parsed.ccAmount !== "number" || !Number.isFinite(parsed.ccAmount)) return null;
    if (parsed.confirmation !== null && !isConfirmation(parsed.confirmation)) return null;
    if (parsed.executeBefore !== null && typeof parsed.executeBefore !== "string") return null;
    if (typeof parsed.createdAt !== "string" || !Number.isFinite(Date.parse(parsed.createdAt))) return null;
    return {
      commandId: parsed.commandId,
      partyId: parsed.partyId,
      ...(typeof parsed.userId === "string" ? { userId: parsed.userId } : {}),
      beginExclusive: parsed.beginExclusive,
      path: parsed.path as PendingSubmissionPath,
      pathLabel: parsed.pathLabel,
      memberId: parsed.memberId,
      requestedBytes: parsed.requestedBytes,
      ccAmount: parsed.ccAmount,
      confirmation: parsed.confirmation === null ? null : parsed.confirmation,
      executeBefore: parsed.executeBefore,
      createdAt: parsed.createdAt,
    };
  } catch {
    return null;
  }
}

export function writePendingSubmission(
  record: PendingSubmission,
  storage: PendingStorage | null,
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(PENDING_SUBMISSION_KEY, JSON.stringify(record));
    return true;
  } catch {
    return false;
  }
}

export function clearPendingSubmission(storage: PendingStorage | null): void {
  if (!storage) return;
  try {
    storage.removeItem(PENDING_SUBMISSION_KEY);
  } catch {
    // The in-memory purchase can still finish when the browser blocks storage.
  }
}

export function readBrowserPendingSubmission(): PendingSubmission | null {
  return readPendingSubmission(browserStorage());
}

export function writeBrowserPendingSubmission(record: PendingSubmission): boolean {
  return writePendingSubmission(record, browserStorage());
}

export function clearBrowserPendingSubmission(): void {
  clearPendingSubmission(browserStorage());
}
