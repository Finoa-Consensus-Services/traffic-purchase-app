import { NextResponse } from "next/server";
import { ScanError } from "@/lib/scan";
import { buildTransferChoiceArguments } from "@/lib/purchase/build-transfer-choice-args";
import { buildTrafficPurchaseMemo } from "@/lib/purchase/memo";
import { fetchTransferFactoryContextDetailed } from "@/lib/purchase/fetch-transfer-factory";
import { loadPublicPurchaseInputs } from "@/lib/purchase/public-purchase-inputs";
import { normalizeMemberId } from "@/lib/validator/normalize-member-id";
import { tokenStandardCcFromBytes } from "@/lib/pricing";
import { formatCcAmount } from "@/lib/purchase/token-standard-constants";
import { pickTrafficReceiverPartyId } from "@/lib/purchase/traffic-receiver";

export const dynamic = "force-dynamic";

type TransferContextBody = {
  senderPartyId?: unknown;
  receiverPartyId?: unknown;
  memberId?: unknown;
  synchronizerId?: unknown;
  ccAmount?: unknown;
  trafficAmountBytes?: unknown;
  inputHoldingCids?: unknown;
};

const MAX_IDENTIFIER_LENGTH = 512;
const MAX_HOLDING_CIDS = 50;

function readParty(value: unknown): string | null {
  return typeof value === "string" &&
    value.trim().length > 0 &&
    value.length <= MAX_IDENTIFIER_LENGTH
    ? value.trim()
    : null;
}

function readCcAmount(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return value;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }
  return null;
}

export async function POST(request: Request) {
  let body: TransferContextBody;
  try {
    body = (await request.json()) as TransferContextBody;
  } catch {
    return NextResponse.json(
      { ok: false, error: "Body must be JSON" },
      { status: 400 },
    );
  }

  const senderPartyId = readParty(body.senderPartyId);
  const receiverPartyId = readParty(body.receiverPartyId);
  const memberIdRaw = readParty(body.memberId);
  const hasSynchronizerOverride =
    body.synchronizerId !== undefined && body.synchronizerId !== null && body.synchronizerId !== "";
  const synchronizerIdOverride = readParty(body.synchronizerId);
  const ccAmount = readCcAmount(body.ccAmount);
  const trafficAmountBytes = readCcAmount(body.trafficAmountBytes);
  if (hasSynchronizerOverride && !synchronizerIdOverride) {
    return NextResponse.json(
      { ok: false, error: "synchronizerId must be a valid identifier." },
      { status: 400 },
    );
  }
  if (Array.isArray(body.inputHoldingCids) && body.inputHoldingCids.length > MAX_HOLDING_CIDS) {
    return NextResponse.json(
      { ok: false, error: `At most ${MAX_HOLDING_CIDS} inputHoldingCids are allowed.` },
      { status: 400 },
    );
  }
  const inputHoldingCids = Array.isArray(body.inputHoldingCids)
    ? body.inputHoldingCids.filter(
        (id): id is string =>
          typeof id === "string" && id.length > 0 && id.length <= MAX_IDENTIFIER_LENGTH,
      )
    : [];

  if (
    !senderPartyId ||
    !receiverPartyId ||
    !memberIdRaw ||
    !ccAmount ||
    !trafficAmountBytes
  ) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "senderPartyId, receiverPartyId, memberId, ccAmount, and trafficAmountBytes are required.",
      },
      { status: 400 },
    );
  }

  const expectedReceiverPartyId = pickTrafficReceiverPartyId();
  if (receiverPartyId !== expectedReceiverPartyId) {
    return NextResponse.json(
      {
        ok: false,
        error: `receiverPartyId must match the configured traffic-purchase receiver (${expectedReceiverPartyId}).`,
      },
      { status: 400 },
    );
  }

  const memberId = normalizeMemberId(memberIdRaw);

  try {
    const inputs = await loadPublicPurchaseInputs();
    if (
      synchronizerIdOverride &&
      synchronizerIdOverride !== inputs.synchronizerId
    ) {
      return NextResponse.json(
        {
          ok: false,
          error: `Public registry synchronizer is ${inputs.synchronizerId}, not ${synchronizerIdOverride}.`,
        },
        { status: 400 },
      );
    }
    const synchronizerId = inputs.synchronizerId;
    const memo = buildTrafficPurchaseMemo({
      memberId,
      synchronizerId,
      migrationId: inputs.migrationId,
    });
    const choiceArguments = buildTransferChoiceArguments({
      senderPartyId,
      receiverPartyId,
      ccAmount,
      instrumentAdmin: inputs.dsoPartyId,
      inputHoldingCids,
      memo,
    });
    const fetched = await fetchTransferFactoryContextDetailed(
      choiceArguments,
      synchronizerId,
      { includePricing: true },
    );
    if (!fetched.pricing) {
      throw new Error(
        "Transfer factory did not disclose ExternalPartyConfigState pricing.",
      );
    }
    const exactCcAmount = tokenStandardCcFromBytes(
      trafficAmountBytes,
      fetched.pricing.rates,
    );
    const exactChoiceArguments = {
      ...fetched.choiceArguments,
      transfer: {
        ...fetched.choiceArguments.transfer,
        amount: formatCcAmount(exactCcAmount),
      },
    };
    return NextResponse.json({
      ok: true,
      receiverPartyId,
      memo,
      synchronizerId,
      migrationId: inputs.migrationId,
      transferFactory: fetched.context,
      choiceArguments: exactChoiceArguments,
      ccAmount: exactCcAmount,
      pricing: fetched.pricing,
    });
  } catch (error) {
    const status = error instanceof ScanError ? error.status : 502;
    const message =
      error instanceof Error ? error.message : "Transfer context failed";
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
