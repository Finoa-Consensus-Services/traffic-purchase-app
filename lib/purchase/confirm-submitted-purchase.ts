import { isCantonUpdateId } from "@partylayer/core";
import type { TransactionConfirmation } from "@partylayer/react";
import type { WalletLedgerReader } from "@partylayer/sdk";
import {
  checkPurchaseConfirmationOnce,
  waitForPurchaseConfirmation,
  type PurchaseConfirmationRequest,
} from "@/lib/purchase/wait-for-purchase-confirmation";

export const UNKNOWN_STATUS_MESSAGE =
  "Submission status is unknown. Check your wallet before retrying.";

/**
 * Total post-submission confirmation budget given to PartyLayer's `useTransactionFlow`.
 * Long enough for Lighthouse to index a newly submitted transaction from Vala or any
 * wallet that does not return a Canton update ID.
 */
export const CONFIRMATION_TIMEOUT_MS = 45_000;

/**
 * Grace period before falling back to Lighthouse API for non-Vala wallets that
 * returned a submission receipt without a Canton update ID.
 */
export const GENERIC_NO_UPDATE_ID_LIGHTHOUSE_DELAY_MS = 4_000;

export const LIGHTHOUSE_POLL_INTERVAL_MS = 1_500;

export type SubmittedPurchaseTransaction = {
  walletId: string;
  partyId: string;
  networkId: string;
  commandId?: string;
  beginExclusive?: number;
  updateId?: string;
  receipt?: {
    commandId?: string;
    walletCommandId?: string;
    updateId?: string;
    submittedAt: number;
  };
};

export type PurchaseLedgerReader = Pick<
  WalletLedgerReader,
  "confirmTransaction" | "resolveCommand"
>;

export type ConfirmSubmittedPurchaseOptions = {
  transaction: SubmittedPurchaseTransaction;
  signal: AbortSignal;
  reader: PurchaseLedgerReader;
  sessionUserId?: string;
  confirmationRequest: PurchaseConfirmationRequest | null;
  genericLighthouseDelayMs?: number;
  lighthousePollIntervalMs?: number;
  checkLighthouseOnce?: typeof checkPurchaseConfirmationOnce;
  waitForLighthouse?: typeof waitForPurchaseConfirmation;
};

/**
 * Vala executes transactions and returns a command receipt without a Canton
 * `1220...` update ID, so we query our Lighthouse API immediately in parallel
 * instead of waiting sequentially behind wallet update-by-id / completions.
 */
export const isWalletWithoutUpdateId = (walletId: string): boolean => {
  const normalized = walletId.trim().toLowerCase();
  return normalized === "vala" || normalized.includes("vala");
};

const createLinkedAbort = (parent: AbortSignal) => {
  const controller = new AbortController();
  const onParentAbort = () => controller.abort(parent.reason);
  if (parent.aborted) {
    controller.abort(parent.reason);
  } else {
    parent.addEventListener("abort", onParentAbort, { once: true });
  }
  const cleanup = () => {
    parent.removeEventListener("abort", onParentAbort);
  };
  return { controller, cleanup };
};

const waitWithEarlyWake = (
  delayMs: number,
  signal: AbortSignal,
  registerWake: (wake: () => void) => void,
): Promise<void> => {
  if (delayMs <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason ?? new DOMException("Aborted", "AbortError"));
      return;
    }
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
      resolve();
    };
    const onAbort = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(signal.reason ?? new DOMException("Aborted", "AbortError"));
    };
    const timer = setTimeout(finish, delayMs);
    signal.addEventListener("abort", onAbort, { once: true });
    registerWake(finish);
  });
};

const commandIdsToCheck = (transaction: SubmittedPurchaseTransaction): string[] => {
  const ids = new Set<string>();
  for (const candidate of [
    transaction.commandId,
    transaction.receipt?.commandId,
    transaction.receipt?.walletCommandId,
  ]) {
    if (typeof candidate === "string" && candidate.trim().length > 0) {
      ids.add(candidate.trim());
    }
  }
  return Array.from(ids);
};

const resolveViaLedgerCommands = async (
  reader: PurchaseLedgerReader,
  transaction: SubmittedPurchaseTransaction,
  sessionUserId: string | undefined,
  signal: AbortSignal,
): Promise<TransactionConfirmation | null> => {
  const ids = commandIdsToCheck(transaction);
  for (const commandId of ids) {
    if (signal.aborted) return null;
    try {
      const resolved = await reader.resolveCommand({
        commandId,
        beginExclusive: transaction.beginExclusive ?? 0,
        userId: sessionUserId,
        signal,
      });
      if (resolved.status === "committed" && isCantonUpdateId(resolved.updateId)) {
        return { status: "confirmed", updateId: resolved.updateId };
      }
      if (resolved.status === "failed") {
        return { status: "failed", reason: resolved.reason };
      }
    } catch {
      if (signal.aborted) return null;
    }
  }
  return null;
};

const raceForDefinitiveOutcome = async (
  tasks: Array<(signal: AbortSignal) => Promise<TransactionConfirmation | null>>,
  parentSignal: AbortSignal,
): Promise<TransactionConfirmation> => {
  const { controller, cleanup } = createLinkedAbort(parentSignal);

  return new Promise<TransactionConfirmation>((resolve) => {
    let remaining = tasks.length;
    let settled = false;

    const finish = (outcome: TransactionConfirmation) => {
      if (settled) return;
      settled = true;
      controller.abort();
      cleanup();
      resolve(outcome);
    };

    if (remaining === 0) {
      finish({ status: "unknown", reason: UNKNOWN_STATUS_MESSAGE });
      return;
    }

    for (const task of tasks) {
      void task(controller.signal)
        .then((outcome) => {
          if (outcome && (outcome.status === "confirmed" || outcome.status === "failed")) {
            finish(outcome);
            return;
          }
          remaining -= 1;
          if (remaining === 0) {
            finish({ status: "unknown", reason: UNKNOWN_STATUS_MESSAGE });
          }
        })
        .catch(() => {
          remaining -= 1;
          if (remaining === 0) {
            finish({ status: "unknown", reason: UNKNOWN_STATUS_MESSAGE });
          }
        });
    }
  });
};

export async function confirmSubmittedPurchase({
  transaction,
  signal,
  reader,
  sessionUserId,
  confirmationRequest,
  genericLighthouseDelayMs = GENERIC_NO_UPDATE_ID_LIGHTHOUSE_DELAY_MS,
  lighthousePollIntervalMs = LIGHTHOUSE_POLL_INTERVAL_MS,
  checkLighthouseOnce = checkPurchaseConfirmationOnce,
  waitForLighthouse = waitForPurchaseConfirmation,
}: ConfirmSubmittedPurchaseOptions): Promise<TransactionConfirmation> {
  const receiptUpdateId =
    transaction.receipt?.updateId && isCantonUpdateId(transaction.receipt.updateId)
      ? transaction.receipt.updateId
      : transaction.updateId && isCantonUpdateId(transaction.updateId)
        ? transaction.updateId
        : null;

  // 1. Wallet already returned a real Canton update ID: verify via wallet ledger reader.
  if (receiptUpdateId) {
    let updateByIdUnavailable = false;
    try {
      const confirmed = await reader.confirmTransaction({ transaction, signal });
      if (confirmed.status === "confirmed" || confirmed.status === "failed") {
        return confirmed;
      }
    } catch {
      if (signal.aborted) {
        return { status: "unknown", reason: UNKNOWN_STATUS_MESSAGE };
      }
      updateByIdUnavailable = true;
    }

    const ledgerResolved = await resolveViaLedgerCommands(
      reader,
      transaction,
      sessionUserId,
      signal,
    );
    if (ledgerResolved) return ledgerResolved;

    if (updateByIdUnavailable) {
      return { status: "confirmed", updateId: receiptUpdateId };
    }

    if (confirmationRequest && !signal.aborted) {
      const found = await checkLighthouseOnce(confirmationRequest, { signal }).catch(
        () => null,
      );
      if (found && isCantonUpdateId(found)) {
        return { status: "confirmed", updateId: found };
      }
    }

    return { status: "unknown", reason: UNKNOWN_STATUS_MESSAGE };
  }

  // 2. No wallet receipt at all (e.g. wallet threw / timed out / disconnected):
  // check ledger + a single Lighthouse lookup right away so unknown-outcome recovery
  // stays fast and never guesses.
  if (!transaction.receipt) {
    try {
      const confirmed = await reader.confirmTransaction({ transaction, signal });
      if (confirmed.status === "confirmed" || confirmed.status === "failed") {
        return confirmed;
      }
    } catch {
      if (signal.aborted) {
        return { status: "unknown", reason: UNKNOWN_STATUS_MESSAGE };
      }
    }

    const ledgerResolved = await resolveViaLedgerCommands(
      reader,
      transaction,
      sessionUserId,
      signal,
    );
    if (ledgerResolved) return ledgerResolved;

    if (confirmationRequest && !signal.aborted) {
      const found = await checkLighthouseOnce(confirmationRequest, { signal }).catch(
        () => null,
      );
      if (found && isCantonUpdateId(found)) {
        return { status: "confirmed", updateId: found };
      }
    }

    return { status: "unknown", reason: UNKNOWN_STATUS_MESSAGE };
  }

  // 3. Vala submitted and returned a receipt without an update ID:
  // query our Lighthouse API immediately in parallel with ledger completions
  // instead of waiting on update-by-id.
  if (isWalletWithoutUpdateId(transaction.walletId)) {
    const tasks: Array<(s: AbortSignal) => Promise<TransactionConfirmation | null>> = [
      (raceSignal) =>
        resolveViaLedgerCommands(reader, transaction, sessionUserId, raceSignal),
    ];

    if (confirmationRequest) {
      tasks.push(async (raceSignal) => {
        const found = await waitForLighthouse(confirmationRequest, {
          signal: raceSignal,
          initialDelayMs: 0,
          delayMs: lighthousePollIntervalMs,
        });
        return isCantonUpdateId(found)
          ? { status: "confirmed", updateId: found }
          : null;
      });
    }

    return raceForDefinitiveOutcome(tasks, signal);
  }

  // 4. Any other wallet that submitted and returned a receipt without an update ID:
  // give ledger confirmation a grace window, then catch via our Lighthouse API
  // (or immediately if ledger confirmation finishes without finding an update ID).
  let wakeLighthouse: (() => void) | null = null;
  let ledgerFinishedWithoutResult = false;
  const triggerLighthouse = () => {
    ledgerFinishedWithoutResult = true;
    wakeLighthouse?.();
  };

  const tasks: Array<(s: AbortSignal) => Promise<TransactionConfirmation | null>> = [
    async (raceSignal) => {
      try {
        const confirmed = await reader.confirmTransaction({
          transaction,
          signal: raceSignal,
        });
        if (confirmed.status === "confirmed" || confirmed.status === "failed") {
          return confirmed;
        }
      } catch {
        if (raceSignal.aborted) return null;
      }

      const ledgerResolved = await resolveViaLedgerCommands(
        reader,
        transaction,
        sessionUserId,
        raceSignal,
      );
      if (ledgerResolved) return ledgerResolved;

      triggerLighthouse();
      return null;
    },
  ];

  if (confirmationRequest) {
    tasks.push(async (raceSignal) => {
      if (!ledgerFinishedWithoutResult && genericLighthouseDelayMs > 0) {
        await waitWithEarlyWake(genericLighthouseDelayMs, raceSignal, (wake) => {
          wakeLighthouse = wake;
          if (ledgerFinishedWithoutResult) wake();
        });
      }
      const found = await waitForLighthouse(confirmationRequest, {
        signal: raceSignal,
        initialDelayMs: 0,
        delayMs: lighthousePollIntervalMs,
      });
      return isCantonUpdateId(found)
        ? { status: "confirmed", updateId: found }
        : null;
    });
  }

  return raceForDefinitiveOutcome(tasks, signal);
}
