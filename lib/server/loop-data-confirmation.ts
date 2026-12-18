import { isCantonUpdateId } from "@partylayer/core";
import { readJsonBody } from "@/lib/http-json";
import { cantonNetworkFromEnv } from "@/lib/purchase/network-info";
import { isRecord, readString as asString } from "@/lib/json-guards";

export type TokenStandardLoopDataPurchase = {
  kind?: "token-standard";
  senderPartyId: string;
  receiverPartyId: string;
  amount: string;
  memo: string;
  inputHoldingCids: string[];
  submittedAfter: string;
};

export type LegacyLoopDataPurchase = {
  kind: "legacy";
  senderPartyId: string;
  memberId: string;
  synchronizerId: string;
  trafficBytes: number;
  submittedAfter: string;
};

export type LoopDataPurchase =
  | TokenStandardLoopDataPurchase
  | LegacyLoopDataPurchase;

type LoopDataTransactionSummary = {
  update_id?: unknown;
  record_time?: unknown;
  choice?: unknown;
};

const CLOCK_SKEW_TOLERANCE_MS = 5_000;

const asStringArray = (value: unknown): string[] | null =>
  Array.isArray(value) && value.every((item) => typeof item === "string")
    ? value
    : null;

const sameStrings = (left: string[], right: string[]): boolean =>
  left.length === right.length && left.every((value, index) => value === right[index]);

const normalizeDecimal = (value: string): string | null => {
  if (!/^\d+(?:\.\d+)?$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  const trimmedFraction = fraction.replace(/0+$/, "");
  const trimmedWhole = whole.replace(/^0+(?=\d)/, "") || "0";
  return trimmedFraction ? `${trimmedWhole}.${trimmedFraction}` : trimmedWhole;
};

const readInteger = (value: unknown): number | null => {
  if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) {
    return value;
  }
  if (typeof value === "string" && /^\d+$/.test(value.trim())) {
    const parsed = Number(value.trim());
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
  }
  return null;
};

/** Compare memos after undoing wallet percent-encoding of the same text. */
const canonicalMemo = (value: string): string => {
  let current = value.trim();
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const decoded = decodeURIComponent(current);
      if (decoded === current) break;
      current = decoded;
    } catch {
      break;
    }
  }
  return current;
};

export const lighthouseApiKey = (
  env: Record<string, string | undefined> = process.env,
): string | null => {
  const raw = (env.LIGHTHOUSE_API_KEY ?? env.LOOP_DATA_API_KEY)?.trim();
  if (!raw) return null;
  const stripped = raw.replace(/^Bearer\s+/i, "").trim();
  return stripped || null;
};

export const loopDataBaseUrl = (
  env: Record<string, string | undefined> = process.env,
): string => {
  const configured =
    env.LIGHTHOUSE_API_BASE_URL?.trim().replace(/\/+$/, "") ||
    env.LOOP_DATA_BASE_URL?.trim().replace(/\/+$/, "");
  if (configured) return configured;

  const tier = cantonNetworkFromEnv(env);
  const hasApiKey = lighthouseApiKey(env) !== null;
  if (tier === "devnet") return "https://data.devnet.looptech.io";
  if (tier === "testnet") {
    return hasApiKey
      ? "https://lighthouse.testnet.cantonloop.com"
      : "https://data.testnet.looptech.io";
  }
  return hasApiKey ? "https://lighthouse.xyz" : "https://data.looptech.io";
};

export const lighthouseApiBaseUrl = loopDataBaseUrl;

type TransferMatch = "exact" | "identity";

/**
 * A wallet may fund the reviewed transfer from a different unlocked coin.
 * Sender, receiver, amount, and memo still have to be the transfer the user reviewed.
 */
const matchingTransferEvent = (
  details: unknown,
  expected: TokenStandardLoopDataPurchase,
): TransferMatch | null => {
  if (!isRecord(details) || !isRecord(details.events)) return null;

  let matched: TransferMatch | null = null;
  for (const event of Object.values(details.events)) {
    if (!isRecord(event) || event.choice !== "TransferFactory_Transfer") continue;

    const actingParties = asStringArray(event.acting_parties);
    if (!actingParties?.includes(expected.senderPartyId)) continue;

    const choiceArgument = isRecord(event.choice_argument) ? event.choice_argument : null;
    const transfer =
      choiceArgument && isRecord(choiceArgument.transfer)
        ? choiceArgument.transfer
        : null;
    if (!transfer) continue;

    const meta = isRecord(transfer.meta) ? transfer.meta : null;
    const values = meta && isRecord(meta.values) ? meta.values : null;
    const memo = typeof values?.memo === "string" ? values.memo : "";
    const amount =
      typeof transfer.amount === "string" ? normalizeDecimal(transfer.amount) : null;
    const expectedAmount = normalizeDecimal(expected.amount);
    if (
      transfer.sender !== expected.senderPartyId ||
      transfer.receiver !== expected.receiverPartyId ||
      !amount ||
      amount !== expectedAmount ||
      canonicalMemo(memo) !== canonicalMemo(expected.memo)
    ) {
      continue;
    }

    const inputHoldingCids = asStringArray(transfer.inputHoldingCids);
    if (inputHoldingCids && sameStrings(inputHoldingCids, expected.inputHoldingCids)) {
      return "exact";
    }
    matched = "identity";
  }
  return matched;
};

const matchingLegacyBuyEvent = (
  details: unknown,
  expected: LegacyLoopDataPurchase,
): boolean => {
  if (!isRecord(details) || !isRecord(details.events)) return false;

  for (const event of Object.values(details.events)) {
    if (!isRecord(event) || event.choice !== "AmuletRules_BuyMemberTraffic") continue;

    const actingParties = asStringArray(event.acting_parties);
    if (!actingParties?.includes(expected.senderPartyId)) continue;

    const choiceArgument = isRecord(event.choice_argument) ? event.choice_argument : null;
    if (!choiceArgument) continue;

    const provider = asString(choiceArgument.provider);
    const memberId = asString(choiceArgument.memberId);
    const trafficAmount = readInteger(choiceArgument.trafficAmount);
    const synchronizerId =
      asString(choiceArgument.synchronizerId) ?? asString(choiceArgument.domainId);

    if (
      provider !== expected.senderPartyId ||
      memberId !== expected.memberId ||
      trafficAmount !== expected.trafficBytes
    ) {
      continue;
    }
    if (synchronizerId && synchronizerId !== expected.synchronizerId) {
      continue;
    }
    return true;
  }

  return false;
};

const matchingPurchaseEvent = (
  details: unknown,
  expected: LoopDataPurchase,
): boolean =>
  expected.kind === "legacy"
    ? matchingLegacyBuyEvent(details, expected)
    : matchingTransferEvent(details, expected) !== null;

export const findLoopDataPurchaseUpdateId = async (
  expected: LoopDataPurchase,
  options?: {
    fetch?: typeof fetch;
    signal?: AbortSignal;
    baseUrl?: string;
    apiKey?: string | null;
    env?: Record<string, string | undefined>;
  },
): Promise<string | null> => {
  const fetcher = options?.fetch ?? fetch;
  const env = options?.env ?? process.env;
  const baseUrl = (options?.baseUrl ?? loopDataBaseUrl(env)).replace(/\/+$/, "");
  const apiKey =
    options?.apiKey !== undefined ? options.apiKey : lighthouseApiKey(env);
  const submittedAfter = Date.parse(expected.submittedAfter);
  if (!Number.isFinite(submittedAfter)) {
    throw new Error("submittedAfter must be an ISO timestamp.");
  }

  const headers: Record<string, string> = { accept: "application/json" };
  if (apiKey) {
    headers.authorization = `Bearer ${apiKey}`;
  }
  const requestInit = (): RequestInit => ({
    headers,
    cache: "no-store",
    ...(apiKey ? { redirect: "manual" as const } : {}),
    signal: options?.signal,
  });

  const listUrl =
    `${baseUrl}/api/parties/${encodeURIComponent(expected.senderPartyId)}/tx?limit=20`;
  const listResponse = await fetcher(listUrl, requestInit());
  if (!listResponse.ok) {
    throw new Error(`Lighthouse API returned ${listResponse.status} for party transactions.`);
  }
  const list = await readJsonBody(listResponse);
  if (list === null) {
    throw new Error("Lighthouse API returned non-JSON for party transactions.");
  }
  const transactions =
    isRecord(list) && Array.isArray(list.transactions)
      ? (list.transactions as LoopDataTransactionSummary[])
      : [];

  const expectedChoice =
    expected.kind === "legacy"
      ? "AmuletRules_BuyMemberTraffic"
      : "TransferFactory_Transfer";
  const earliestRecordMs = submittedAfter - CLOCK_SKEW_TOLERANCE_MS;

  const candidates = transactions.filter((transaction) => {
    const updateId = asString(transaction.update_id);
    const recordTime = asString(transaction.record_time);
    const choice = asString(transaction.choice);
    return (
      updateId !== null &&
      isCantonUpdateId(updateId) &&
      recordTime !== null &&
      Date.parse(recordTime) >= earliestRecordMs &&
      (choice === null || choice === expectedChoice)
    );
  });

  let best: { updateId: string; at: number } | null = null;
  for (const candidate of candidates) {
    const updateId = candidate.update_id as string;
    const detailResponse = await fetcher(
      `${baseUrl}/api/transactions/${encodeURIComponent(updateId)}`,
      requestInit(),
    );
    if (!detailResponse.ok) continue;

    const details = await readJsonBody(detailResponse);
    if (details === null) continue;
    if (!matchingPurchaseEvent(details, expected)) continue;
    const at = Date.parse(candidate.record_time as string);
    if (!best || at < best.at) best = { updateId, at };
  }

  return best?.updateId ?? null;
};
