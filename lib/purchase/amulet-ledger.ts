import type { LedgerApiParams } from "@partylayer/core";
import { parseLedgerApiResponse, readLedgerOffset } from "@partylayer/sdk";
import {
  isTransientLedgerReadError,
  shouldContinueAcsFallback,
} from "@/lib/dapp/errors";
import { isRecord, readNumber } from "@/lib/json-guards";

/** Parse Canton Coin / decimal string amounts from ledger or Scan payloads. */
export function readCoin(value: unknown): number {
  return readNumber(value) ?? 0;
}

export type LedgerApiFn = (params: LedgerApiParams) => Promise<unknown>;

export type AmuletHolding = {
  contractId: string;
  amountCc: number;
};

/** Token-standard holding interface (same as wallet SDK listHoldingUtxos). */
export const HOLDING_INTERFACE_ID =
  "#splice-api-token-holding-v1:Splice.Api.Token.HoldingV1:Holding";

const HOLDING_INTERFACE_ID_V2 =
  "#splice-api-token-holding-v2:Splice.Api.Token.HoldingV2:Holding";

function templateIdString(raw: unknown): string {
  if (typeof raw === "string") {
    return raw;
  }
  if (!isRecord(raw)) {
    return "";
  }
  if (typeof raw.templateId === "string") {
    return raw.templateId;
  }
  const moduleName = raw.moduleName;
  const entityName = raw.entityName;
  const packageId = raw.packageId;
  if (typeof moduleName === "string" && typeof entityName === "string") {
    if (typeof packageId === "string" && packageId.length > 0) {
      return `#${packageId}:${moduleName}:${entityName}`;
    }
    return `${moduleName}:${entityName}`;
  }
  return "";
}

function pickCreatePayloadFromEvent(ce: Record<string, unknown>): Record<string, unknown> {
  const candidates = [
    ce.createArgument,
    ce.create_argument,
    ce.createArguments,
    ce.create_arguments,
    ce.payload,
  ];
  for (const candidate of candidates) {
    if (
      isRecord(candidate) &&
      !Array.isArray(candidate) &&
      Object.keys(candidate).length > 0
    ) {
      return candidate;
    }
  }
  const fallback = candidates.find((c) => isRecord(c));
  return fallback ?? {};
}

function createdEventFromAcsRow(row: unknown): Record<string, unknown> | null {
  if (!isRecord(row)) {
    return null;
  }
  const entry = row.contractEntry;
  if (isRecord(entry) && isRecord(entry.JsActiveContract)) {
    const created = entry.JsActiveContract.createdEvent;
    if (isRecord(created)) {
      return created;
    }
  }
  if (isRecord(row.createdEvent)) {
    return row.createdEvent;
  }
  if (isRecord(row.created_event)) {
    return row.created_event;
  }
  return null;
}

function holdingViewFromCreatedEvent(
  createdEvent: Record<string, unknown>,
): Record<string, unknown> | null {
  const views = createdEvent.interfaceViews ?? createdEvent.interface_views;
  if (!Array.isArray(views)) {
    return null;
  }
  for (const view of views) {
    if (!isRecord(view)) {
      continue;
    }
    const interfaceId = templateIdString(view.interfaceId ?? view.interface_id);
    if (!interfaceId.includes("Holding")) {
      continue;
    }
    const viewValue = view.viewValue ?? view.view_value;
    if (isRecord(viewValue)) {
      return viewValue;
    }
  }
  return null;
}

function isUnlockedHolding(viewValue: Record<string, unknown>, now = new Date()): boolean {
  const lock = viewValue.lock;
  if (lock == null) {
    return true;
  }
  if (!isRecord(lock)) {
    return false;
  }
  const expiresAt = lock.expiresAt ?? lock.expires_at;
  if (typeof expiresAt !== "string" || !expiresAt.trim()) {
    return false;
  }
  const expires = new Date(expiresAt);
  return Number.isFinite(expires.getTime()) && expires <= now;
}

function amuletInstrumentId(viewValue: Record<string, unknown>): string | null {
  const instrument = viewValue.instrumentId ?? viewValue.instrument_id;
  if (!isRecord(instrument)) {
    return null;
  }
  const id = instrument.id;
  return typeof id === "string" ? id : null;
}

export function amuletAmountFromContract(entry: unknown): number {
  const createdEvent = createdEventFromAcsRow(entry) ?? (isRecord(entry) ? entry : null);
  if (!createdEvent) {
    return 0;
  }
  const holdingView = holdingViewFromCreatedEvent(createdEvent);
  if (holdingView && amuletInstrumentId(holdingView) === "Amulet") {
    return readCoin(holdingView.amount);
  }
  const payload = pickCreatePayloadFromEvent(createdEvent);
  const amount = payload.amount;
  if (isRecord(amount) && "initialAmount" in amount) {
    return readCoin(amount.initialAmount);
  }
  return readCoin(amount);
}

function flattenAcsRows(body: unknown): unknown[] {
  const payload = parseLedgerApiResponse(body);
  if (Array.isArray(payload)) {
    return payload;
  }
  if (!isRecord(payload)) {
    return [];
  }
  for (const key of ["activeContracts", "active_contracts", "active_contract"]) {
    const rows = payload[key];
    if (Array.isArray(rows)) {
      return rows;
    }
  }
  return [];
}

function parseSpendableAmuletRow(row: unknown): AmuletHolding | null {
  const createdEvent = createdEventFromAcsRow(row);
  if (!createdEvent) {
    return null;
  }
  const contractId =
    typeof createdEvent.contractId === "string"
      ? createdEvent.contractId
      : typeof createdEvent.contract_id === "string"
        ? createdEvent.contract_id
        : null;
  if (!contractId) {
    return null;
  }

  const holdingView = holdingViewFromCreatedEvent(createdEvent);
  if (holdingView) {
    if (amuletInstrumentId(holdingView) !== "Amulet") {
      return null;
    }
    if (!isUnlockedHolding(holdingView)) {
      return null;
    }
    const amountCc = readCoin(holdingView.amount);
    return amountCc > 0 ? { contractId, amountCc } : null;
  }

  const templateId = templateIdString(createdEvent.templateId ?? createdEvent.template_id);
  const isLegacyAmulet =
    templateId.includes("Splice.Amulet:Amulet") || templateId.includes("splice-amulet");
  if (!isLegacyAmulet) {
    return null;
  }
  const amountCc = amuletAmountFromContract(row);
  return amountCc > 0 ? { contractId, amountCc } : null;
}

async function ledgerEndOffset(ledgerApi: LedgerApiFn): Promise<number> {
  return readLedgerOffset(
    await ledgerApi({
      requestMethod: "get",
      resource: "/v2/state/ledger-end",
    }),
  );
}

function interfaceFilterCumulative(interfaceId: string): Record<string, unknown>[] {
  return [
    {
      identifierFilter: {
        InterfaceFilter: {
          value: {
            interfaceId,
            includeInterfaceView: true,
            includeCreatedEventBlob: false,
          },
        },
      },
    },
  ];
}

function wildcardFilterCumulative(): Record<string, unknown>[] {
  return [
    {
      identifierFilter: {
        WildcardFilter: {
          value: {
            includeCreatedEventBlob: false,
          },
        },
      },
    },
  ];
}

function templateFilterCumulative(templateId: string): Record<string, unknown>[] {
  return [
    {
      identifierFilter: {
        TemplateFilter: {
          value: {
            templateId,
            includeCreatedEventBlob: false,
          },
        },
      },
    },
  ];
}

const QUALIFIED_AMULET_TEMPLATE_ID = "#splice-amulet:Splice.Amulet:Amulet";
const UNQUALIFIED_AMULET_TEMPLATE_ID = "Splice.Amulet:Amulet";

function currentAcsBody(
  partyId: string,
  activeAtOffset: number,
  cumulative: Record<string, unknown>[],
): Record<string, unknown> {
  return {
    eventFormat: {
      filtersByParty: {
        [partyId]: { cumulative },
      },
      verbose: true,
    },
    activeAtOffset,
  };
}

function deprecatedAcsBody(
  partyId: string,
  activeAtOffset: number,
  cumulative: Record<string, unknown>[],
): Record<string, unknown> {
  return {
    filter: {
      filtersByParty: {
        [partyId]: { cumulative },
      },
    },
    verbose: true,
    activeAtOffset,
  };
}

type AcsQuerySpec = {
  body: Record<string, unknown>;
  kind: "holding-v1" | "holding-v2" | "template" | "wildcard";
};

function buildAmuletTemplateOnlyBodies(
  partyId: string,
  activeAtOffset: number,
): AcsQuerySpec[] {
  // Keep the package-name-qualified template separate from the legacy
  // unqualified identifier so strict Canton 3.x participants (e.g. MainNet
  // Loop) never reject the primary request with HTTP 400.
  const qualified = templateFilterCumulative(QUALIFIED_AMULET_TEMPLATE_ID);
  const unqualified = templateFilterCumulative(UNQUALIFIED_AMULET_TEMPLATE_ID);
  return [
    { kind: "template", body: currentAcsBody(partyId, activeAtOffset, qualified) },
    { kind: "template", body: currentAcsBody(partyId, activeAtOffset, unqualified) },
    { kind: "template", body: deprecatedAcsBody(partyId, activeAtOffset, qualified) },
    { kind: "template", body: deprecatedAcsBody(partyId, activeAtOffset, unqualified) },
  ];
}

/** ACS request bodies for the ledger client. */
function buildActiveContractsBodies(
  partyId: string,
  activeAtOffset: number,
): AcsQuerySpec[] {
  const holdingV1 = interfaceFilterCumulative(HOLDING_INTERFACE_ID);
  const holdingV2 = interfaceFilterCumulative(HOLDING_INTERFACE_ID_V2);
  const wildcard = wildcardFilterCumulative();
  // Canton 3.6+ and Loop require eventFormat. Query Holding V1 alone first so
  // MainNet participants that do not vet Holding V2 or reject unqualified
  // template IDs succeed on the very first call without HTTP 400. Fall back to
  // wildcard (which also covers legacy Splice.Amulet contracts) and only query
  // Holding V2 if the party actually has active contracts that did not parse as
  // Holding V1 / legacy Amulet.
  return [
    { kind: "holding-v1", body: currentAcsBody(partyId, activeAtOffset, holdingV1) },
    { kind: "wildcard", body: currentAcsBody(partyId, activeAtOffset, wildcard) },
    { kind: "holding-v2", body: currentAcsBody(partyId, activeAtOffset, holdingV2) },
    { kind: "holding-v1", body: deprecatedAcsBody(partyId, activeAtOffset, holdingV1) },
    { kind: "wildcard", body: deprecatedAcsBody(partyId, activeAtOffset, wildcard) },
  ];
}

async function listAmuletHoldingsFromBodies(
  ledgerApi: LedgerApiFn,
  queries: AcsQuerySpec[],
): Promise<AmuletHolding[]> {
  let successfulResponses = 0;
  let lastError: unknown = null;
  let lastCurrentFormatError: unknown = null;
  let currentFormatSucceeded = false;
  let confirmedEmptyLedger = false;
  for (const { body, kind } of queries) {
    const currentFormat = "eventFormat" in body;
    if (!currentFormat && currentFormatSucceeded) {
      continue;
    }
    if (confirmedEmptyLedger) {
      break;
    }
    let rows: unknown[];
    try {
      const response = await ledgerApi({
        requestMethod: "post",
        resource: "/v2/state/active-contracts",
        body,
      });
      rows = flattenAcsRows(response);
      successfulResponses += 1;
      if (currentFormat) {
        currentFormatSucceeded = true;
      }
    } catch (error) {
      lastError = error;
      if (currentFormat) {
        lastCurrentFormatError = error;
      }
      if (!shouldContinueAcsFallback(error)) {
        throw error;
      }
      continue;
    }
    const byCid = new Map<string, AmuletHolding>();
    for (const row of rows) {
      const parsed = parseSpendableAmuletRow(row);
      if (parsed) {
        byCid.set(parsed.contractId, parsed);
      }
    }
    if (byCid.size > 0) {
      return [...byCid.values()].sort((a, b) => b.amountCc - a.amountCc);
    }
    if (kind === "wildcard" && rows.length === 0) {
      confirmedEmptyLedger = true;
    }
  }

  if (successfulResponses === 0 && lastError) {
    // A deprecated fallback's validation failure is less useful than the
    // failure from the current Canton request that preceded it.
    throw lastCurrentFormatError ?? lastError;
  }
  return [];
}

/** Unlocked Amulet holdings for a party (Canton Coin UTXOs). */
export async function listAmuletHoldings(
  ledgerApi: LedgerApiFn,
  partyId: string,
): Promise<AmuletHolding[]> {
  const activeAtOffset = await ledgerEndOffset(ledgerApi);
  return listAmuletHoldingsFromBodies(
    ledgerApi,
    buildActiveContractsBodies(partyId, activeAtOffset),
  );
}

/** Legacy path reads Splice.Amulet contracts, not Holding rows. */
export async function listLegacyInputAmuletHoldings(
  ledgerApi: LedgerApiFn,
  partyId: string,
): Promise<AmuletHolding[]> {
  const activeAtOffset = await ledgerEndOffset(ledgerApi);
  const fromTemplates = await listAmuletHoldingsFromBodies(
    ledgerApi,
    buildAmuletTemplateOnlyBodies(partyId, activeAtOffset),
  );
  if (fromTemplates.length > 0) {
    return fromTemplates;
  }
  return listAmuletHoldings(ledgerApi, partyId);
}

export function totalAmuletBalanceCc(holdings: AmuletHolding[]): number {
  let total = 0;
  for (const row of holdings) {
    total += row.amountCc;
  }
  return total;
}

export const BALANCE_STALE_TIME_MS = 30_000;
export const TRANSIENT_BALANCE_RETRY_DELAY_MS = 1_200;

function waitForRetryDelay(delayMs: number, signal?: AbortSignal): Promise<void> {
  if (delayMs <= 0) {
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason ?? new DOMException("Aborted", "AbortError"));
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason ?? new DOMException("Aborted", "AbortError"));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, delayMs);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export async function fetchAmuletBalanceCc(
  ledgerApi: LedgerApiFn,
  partyId: string,
): Promise<{ totalCc: number; holdings: AmuletHolding[] }> {
  const holdings = await listAmuletHoldings(ledgerApi, partyId);
  return { totalCc: totalAmuletBalanceCc(holdings), holdings };
}

/**
 * Load Amulet balance with at most one delayed retry for transient non-429
 * ledger proxy failures (e.g. Loop MainNet returning HTTP 400 or "Ledger access
 * unavailable" immediately after connect before a manual retry succeeds).
 */
export async function fetchAmuletBalanceCcWithRetry(
  ledgerApi: LedgerApiFn,
  partyId: string,
  options: {
    allowTransientRetry?: boolean;
    retryDelayMs?: number;
    signal?: AbortSignal;
  } = {},
): Promise<{ totalCc: number; holdings: AmuletHolding[] }> {
  const {
    allowTransientRetry = false,
    retryDelayMs = TRANSIENT_BALANCE_RETRY_DELAY_MS,
    signal,
  } = options;
  try {
    return await fetchAmuletBalanceCc(ledgerApi, partyId);
  } catch (error) {
    if (
      !allowTransientRetry ||
      signal?.aborted ||
      !isTransientLedgerReadError(error)
    ) {
      throw error;
    }
    await waitForRetryDelay(retryDelayMs, signal);
    if (signal?.aborted) {
      throw signal.reason ?? new DOMException("Aborted", "AbortError");
    }
    return fetchAmuletBalanceCc(ledgerApi, partyId);
  }
}

function selectCidsFromHoldings(
  amulets: AmuletHolding[],
  minCc: number,
): string[] {
  const selected: string[] = [];
  let total = 0;
  for (const row of amulets) {
    selected.push(row.contractId);
    total += row.amountCc;
    if (total >= minCc) {
      return selected;
    }
  }
  if (selected.length === 0) {
    throw new Error("No unlocked Canton Coin holdings found for this party.");
  }
  throw new Error(
    `Holdings cover ${total.toFixed(4)} CC but the quote needs about ${minCc.toFixed(4)} CC.`,
  );
}

export async function selectInputAmuletCids(
  ledgerApi: LedgerApiFn,
  partyId: string,
  minCc: number,
): Promise<string[]> {
  const amulets = await listAmuletHoldings(ledgerApi, partyId);
  return selectCidsFromHoldings(amulets, minCc);
}

export async function selectLegacyInputAmuletCids(
  ledgerApi: LedgerApiFn,
  partyId: string,
  minCc: number,
): Promise<string[]> {
  const amulets = await listLegacyInputAmuletHoldings(ledgerApi, partyId);
  return selectCidsFromHoldings(amulets, minCc);
}

/** Reject before wallet submit when a selected input was spent or archived. */
export async function assertInputAmuletCidsActive(
  ledgerApi: LedgerApiFn,
  partyId: string,
  inputCids: string[],
): Promise<void> {
  if (inputCids.length === 0) {
    return;
  }
  const activeIds = new Set(
    (await listLegacyInputAmuletHoldings(ledgerApi, partyId)).map(
      (row) => row.contractId,
    ),
  );
  const missing = inputCids.filter((cid) => !activeIds.has(cid));
  if (missing.length > 0) {
    throw new Error(
      `Selected Canton Coin input is no longer active (${missing[0].slice(0, 16)}…). ` +
        "Refresh the page and submit again immediately.",
    );
  }
}

export function formatInsufficientAmuletBalance(
  totalCc: number,
  requiredCc: number,
): string {
  return `Insufficient Canton Coin: wallet holds ${totalCc.toFixed(4)} CC but this purchase needs about ${requiredCc.toFixed(4)} CC.`;
}
