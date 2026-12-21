import { isCantonUpdateId } from "@partylayer/core";
import { readJsonBody } from "@/lib/http-json";
import { isRecord } from "@/lib/json-guards";

export type TokenStandardConfirmationRequest = {
  kind?: "token-standard";
  senderPartyId: string;
  receiverPartyId: string;
  amount: string;
  memo: string;
  inputHoldingCids: string[];
  submittedAfter: string;
};

export type LegacyConfirmationRequest = {
  kind: "legacy";
  senderPartyId: string;
  memberId: string;
  synchronizerId: string;
  trafficBytes: number;
  submittedAfter: string;
};

export type PurchaseConfirmationRequest =
  | TokenStandardConfirmationRequest
  | LegacyConfirmationRequest;

const readPositiveInteger = (value: unknown): number | null => {
  if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) {
    return value;
  }
  if (typeof value === "string" && /^\d+$/.test(value.trim())) {
    const parsed = Number(value.trim());
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
  }
  return null;
};

/** Read the traffic purchase identity from the command the wallet actually receives. */
export const purchaseConfirmationFromPrepare = (
  params: { commands?: unknown; synchronizerId?: unknown },
  submittedAfter: string,
): PurchaseConfirmationRequest | null => {
  if (!Array.isArray(params.commands)) return null;

  for (const command of params.commands) {
    if (!isRecord(command) || !isRecord(command.ExerciseCommand)) continue;
    const exercise = command.ExerciseCommand;
    if (!isRecord(exercise.choiceArgument)) continue;

    if (exercise.choice === "TransferFactory_Transfer") {
      const transfer = isRecord(exercise.choiceArgument.transfer)
        ? exercise.choiceArgument.transfer
        : null;
      const meta = transfer && isRecord(transfer.meta) ? transfer.meta : null;
      const values = meta && isRecord(meta.values) ? meta.values : null;
      const memo = typeof values?.memo === "string" ? values.memo : "";
      const amount = typeof transfer?.amount === "string" ? transfer.amount : "";
      const senderPartyId = typeof transfer?.sender === "string" ? transfer.sender : "";
      const receiverPartyId =
        typeof transfer?.receiver === "string" ? transfer.receiver : "";
      const inputHoldingCids = Array.isArray(transfer?.inputHoldingCids)
        ? transfer.inputHoldingCids.filter(
            (value): value is string => typeof value === "string" && value.length > 0,
          )
        : [];
      if (
        !senderPartyId ||
        !receiverPartyId ||
        !amount ||
        !memo.startsWith("splice/memo:") ||
        inputHoldingCids.length === 0
      ) {
        continue;
      }
      return {
        senderPartyId,
        receiverPartyId,
        amount,
        memo,
        inputHoldingCids,
        submittedAfter,
      };
    }

    if (exercise.choice === "AmuletRules_BuyMemberTraffic") {
      const senderPartyId =
        typeof exercise.choiceArgument.provider === "string"
          ? exercise.choiceArgument.provider
          : "";
      const memberId =
        typeof exercise.choiceArgument.memberId === "string"
          ? exercise.choiceArgument.memberId
          : "";
      const synchronizerId =
        typeof exercise.choiceArgument.synchronizerId === "string"
          ? exercise.choiceArgument.synchronizerId
          : typeof exercise.choiceArgument.domainId === "string"
            ? exercise.choiceArgument.domainId
            : typeof params.synchronizerId === "string"
              ? params.synchronizerId
              : "";
      const trafficBytes = readPositiveInteger(exercise.choiceArgument.trafficAmount);
      if (!senderPartyId || !memberId || !synchronizerId || trafficBytes === null) {
        continue;
      }
      return {
        kind: "legacy",
        senderPartyId,
        memberId,
        synchronizerId,
        trafficBytes,
        submittedAfter,
      };
    }
  }

  return null;
};

const waitForNextAttempt = (
  delayMs: number,
  signal: AbortSignal,
): Promise<void> =>
  new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason ?? new DOMException("Aborted", "AbortError"));
      return;
    }
    const handleAbort = () => {
      clearTimeout(timer);
      reject(signal.reason ?? new DOMException("Aborted", "AbortError"));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", handleAbort);
      resolve();
    }, delayMs);
    signal.addEventListener("abort", handleAbort, { once: true });
  });

/**
 * Give PartyLayer and the wallet time to report the update before asking Lighthouse
 * as a fallback while a wallet callback is still hanging.
 */
export const PURCHASE_CONFIRMATION_FALLBACK_DELAY_MS = 8_000;

export const checkPurchaseConfirmationOnce = async (
  expected: PurchaseConfirmationRequest,
  options: {
    signal: AbortSignal;
    fetch?: typeof fetch;
  },
): Promise<string | null> => {
  const fetcher = options.fetch ?? fetch;
  try {
    const response = await fetcher("/api/purchase/confirmation", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(expected),
      cache: "no-store",
      signal: options.signal,
    });
    if (response.ok) {
      const body = (await readJsonBody(response)) as { updateId?: unknown } | null;
      if (!body) return null;
      if (typeof body.updateId === "string" && isCantonUpdateId(body.updateId)) {
        return body.updateId;
      }
    }
  } catch (error) {
    if (options.signal.aborted) throw error;
  }
  return null;
};

export const waitForPurchaseConfirmation = async (
  expected: PurchaseConfirmationRequest,
  options: {
    signal: AbortSignal;
    delayMs?: number;
    initialDelayMs?: number;
    fetch?: typeof fetch;
  },
): Promise<string> => {
  const delayMs = options.delayMs ?? 1_500;
  if (options.initialDelayMs && options.initialDelayMs > 0) {
    await waitForNextAttempt(options.initialDelayMs, options.signal);
  }

  while (!options.signal.aborted) {
    const found = await checkPurchaseConfirmationOnce(expected, {
      signal: options.signal,
      fetch: options.fetch,
    });
    if (found) return found;

    await waitForNextAttempt(delayMs, options.signal);
  }

  throw options.signal.reason ?? new DOMException("Aborted", "AbortError");
};
