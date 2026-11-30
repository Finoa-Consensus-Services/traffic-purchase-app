import type { TrafficRates } from "@/lib/pricing";

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function readPositiveNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return value;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }
  return null;
}

export type ExternalPartyTransferPricing = {
  snapshotId: string;
  targetArchiveAfter: string | null;
  rates: TrafficRates;
};

/**
 * Read the pricing snapshot that the transfer command itself references.
 * Token Standard traffic purchases do not use the current OpenMiningRound price.
 */
export function parseExternalPartyTransferPricing(
  transferFactoryPayload: unknown,
): ExternalPartyTransferPricing | null {
  if (!isRecord(transferFactoryPayload)) return null;
  const choiceContext = transferFactoryPayload.choiceContext;
  if (!isRecord(choiceContext) || !Array.isArray(choiceContext.disclosedContracts)) {
    return null;
  }

  for (const row of choiceContext.disclosedContracts) {
    if (!isRecord(row)) continue;
    const templateId = readString(row.templateId) ?? readString(row.template_id);
    if (!templateId?.endsWith(":Splice.ExternalPartyConfigState:ExternalPartyConfigState")) {
      continue;
    }
    const payload = row.debugPayload;
    if (!isRecord(payload)) continue;
    const amuletPriceUsd = readPositiveNumber(payload.amuletPrice);
    const extraTrafficPriceUsdPerMb = readPositiveNumber(payload.trafficPrice);
    const minTopupBytes = readPositiveNumber(payload.minTrafficTopupAmount);
    const snapshotId =
      readString(row.contractId) ?? readString(row.contract_id) ?? "unknown";
    if (
      amuletPriceUsd === null ||
      extraTrafficPriceUsdPerMb === null ||
      minTopupBytes === null
    ) {
      continue;
    }
    return {
      snapshotId,
      targetArchiveAfter: readString(payload.targetArchiveAfter),
      rates: {
        amuletPriceUsd,
        extraTrafficPriceUsdPerMb,
        minTopupBytes,
      },
    };
  }
  return null;
}
