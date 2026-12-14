import { NextResponse } from "next/server";
import { isTrafficPurchaseMemo } from "@/lib/purchase/memo";
import {
  MAX_IDENTIFIER_LENGTH,
  parseJsonBody,
  readBoundedString,
  validateTrafficReceiverPartyId,
} from "@/lib/server/api-route";
import {
  findLoopDataPurchaseUpdateId,
  type LoopDataPurchase,
} from "@/lib/server/loop-data-confirmation";

export const dynamic = "force-dynamic";

type ConfirmationBody = Partial<Record<keyof LoopDataPurchase, unknown>>;

export async function POST(request: Request) {
  const parsed = await parseJsonBody<ConfirmationBody>(request, "Body must be JSON.");
  if (!parsed.ok) return parsed.response;
  const { body } = parsed;

  const senderPartyId = readBoundedString(body.senderPartyId);
  const receiverPartyId = readBoundedString(body.receiverPartyId);
  const amount = readBoundedString(body.amount, 128);
  const memo = readBoundedString(body.memo, 2_048);
  const submittedAfter = readBoundedString(body.submittedAfter, 64);
  const rawInputHoldingCids = body.inputHoldingCids;
  const rawInputHoldingCount = Array.isArray(rawInputHoldingCids)
    ? rawInputHoldingCids.length
    : -1;
  const inputHoldingCids = Array.isArray(rawInputHoldingCids)
    ? rawInputHoldingCids.filter(
        (value): value is string =>
          typeof value === "string" &&
          value.length > 0 &&
          value.length <= MAX_IDENTIFIER_LENGTH,
      )
    : null;
  const submittedAt = submittedAfter ? Date.parse(submittedAfter) : NaN;
  const now = Date.now();

  if (
    !senderPartyId ||
    !receiverPartyId ||
    !amount ||
    !/^\d+(?:\.\d+)?$/.test(amount) ||
    !memo ||
    !isTrafficPurchaseMemo(memo) ||
    !submittedAfter ||
    !Number.isFinite(submittedAt) ||
    submittedAt < now - 15 * 60_000 ||
    submittedAt > now + 60_000 ||
    !inputHoldingCids ||
    inputHoldingCids.length === 0 ||
    inputHoldingCids.length > 50 ||
    inputHoldingCids.length !== rawInputHoldingCount
  ) {
    return NextResponse.json(
      { ok: false, error: "A complete Token Standard transfer is required." },
      { status: 400 },
    );
  }

  const receiverError = validateTrafficReceiverPartyId(receiverPartyId);
  if (receiverError) return receiverError;

  try {
    const updateId = await findLoopDataPurchaseUpdateId(
      {
        senderPartyId,
        receiverPartyId,
        amount,
        memo,
        inputHoldingCids,
        submittedAfter,
      },
      { signal: request.signal },
    );
    return NextResponse.json(
      { ok: true, updateId },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : "Confirmation lookup failed.",
      },
      { status: 502 },
    );
  }
}
