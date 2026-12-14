import type { LedgerApiParams } from "@canton-network/dapp-sdk";
import { ledgerOffset, unwrapLedgerPayload } from "@/lib/dapp/ledger-response";
import { isRecord, readTrimmedString as readString } from "@/lib/json-guards";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Canton update ids are multihashes. A submission or command id is a UUID. */
export function isLedgerUpdateId(value: string): boolean {
  const id = value.trim();
  return id.startsWith("1220") && /^[0-9a-f]+$/i.test(id) && !UUID_PATTERN.test(id);
}

export function needsLedgerUpdateLookup(updateId: string | null | undefined): boolean {
  const id = updateId?.trim() ?? "";
  return id.length === 0 || UUID_PATTERN.test(id);
}

/** Pull the ledger update id for one of the submitted command or submission ids. */
export function completionUpdateId(payload: unknown, ids: string[]): string | null {
  const wanted = new Set(ids.map((id) => id.trim()).filter((id) => id.length > 0));
  return visit(payload, wanted, 0);
}

function visit(node: unknown, wanted: Set<string>, depth: number): string | null {
  if (depth > 8 || node == null) {
    return null;
  }
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = visit(item, wanted, depth + 1);
      if (found) {
        return found;
      }
    }
    return null;
  }
  if (!isRecord(node)) {
    return null;
  }
  const commandId = readString(node.commandId);
  const submissionId = readString(node.submissionId);
  const updateId = readString(node.updateId);
  const matches =
    (commandId !== null && wanted.has(commandId)) ||
    (submissionId !== null && wanted.has(submissionId));
  if (matches && updateId && isLedgerUpdateId(updateId)) {
    return updateId;
  }
  for (const value of Object.values(node)) {
    const found = visit(value, wanted, depth + 1);
    if (found) {
      return found;
    }
  }
  return null;
}

/** Loop's ledger proxy rejects a resource that carries a query string. */
export const COMPLETIONS_RESOURCE = "/v2/commands/completions";

export const COMPLETIONS_QUERY: Readonly<Record<string, string>> = {
  limit: "100",
  stream_idle_timeout_ms: "500",
};

/**
 * Strip any query string from `resource` and restore `COMPLETIONS_QUERY` when
 * PartyLayer's bridge dropped `query` on `/v2/commands/completions`.
 */
export function normalizeLedgerResourceAndQuery(
  rawResource: string,
  extraQuery?: Record<string, unknown>,
): { resource: string; query?: Record<string, unknown> } {
  const resource = rawResource.split("?")[0] ?? rawResource;
  const query =
    resource === COMPLETIONS_RESOURCE
      ? { ...COMPLETIONS_QUERY, ...(extraQuery ?? {}) }
      : extraQuery;
  return { resource, query };
}

function offsetNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && /^-?\d+$/.test(value.trim())) {
    const parsed = Number(value.trim());
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/** Latest offset the completions stream has consumed without returning our command. */
export function completionCheckpointOffset(payload: unknown): number | null {
  return checkpointOffset(payload, 0);
}

function checkpointOffset(node: unknown, depth: number): number | null {
  if (depth > 8 || node == null) return null;
  if (Array.isArray(node)) {
    let latest: number | null = null;
    for (const item of node) {
      const found = checkpointOffset(item, depth + 1);
      if (found !== null) latest = latest === null ? found : Math.max(latest, found);
    }
    return latest;
  }
  if (!isRecord(node)) return null;
  const checkpoint = node.OffsetCheckpoint;
  if (isRecord(checkpoint)) {
    const value = isRecord(checkpoint.value) ? checkpoint.value.offset : checkpoint.offset;
    const parsed = offsetNumber(value);
    if (parsed !== null) return parsed;
  }
  let latest: number | null = null;
  for (const value of Object.values(node)) {
    const found = checkpointOffset(value, depth + 1);
    if (found !== null) latest = latest === null ? found : Math.max(latest, found);
  }
  return latest;
}

type LedgerCall = (params: LedgerApiParams) => Promise<unknown>;

export async function readLedgerEndOffset(ledgerApi: LedgerCall): Promise<number> {
  return ledgerOffset(
    await ledgerApi({
      requestMethod: "get",
      resource: "/v2/state/ledger-end",
    }),
  );
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/** Wallet updateId is the submission id. Lighthouse wants the ledger update id. */
export async function resolveSubmittedUpdateId(
  ledgerApi: LedgerCall,
  input: {
    partyId: string;
    userId?: string | null;
    commandOrSubmissionIds: string[];
    beginExclusive: number;
    reportedUpdateId?: string | null;
    attempts?: number;
  },
): Promise<string | null> {
  const reported = input.reportedUpdateId?.trim() ?? "";
  if (reported && isLedgerUpdateId(reported)) {
    return reported;
  }
  const ids = input.commandOrSubmissionIds;
  const attempts = input.attempts ?? 5;
  let beginExclusive = input.beginExclusive;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const response = unwrapLedgerPayload(
        await ledgerApi({
          requestMethod: "post",
          resource: COMPLETIONS_RESOURCE,
          body: {
            ...(input.userId ? { userId: input.userId } : {}),
            parties: [input.partyId],
            beginExclusive,
          },
          query: { ...COMPLETIONS_QUERY },
        }),
      );
      const updateId = completionUpdateId(response, ids);
      if (updateId) {
        return updateId;
      }
      const checkpoint = completionCheckpointOffset(response);
      if (checkpoint !== null && checkpoint > beginExclusive) {
        beginExclusive = checkpoint;
      }
    } catch {
      // The receipt can still show the command reference if completions are unavailable.
    }
    if (attempt + 1 < attempts) {
      await wait(400);
    }
  }
  return null;
}
