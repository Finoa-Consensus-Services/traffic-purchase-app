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

type ConfirmationBody = Record<string, unknown>;

const isValidSubmissionTime = (submittedAfter: string | null): boolean => {
  if (!submittedAfter) return false;
  const submittedAt = Date.parse(submittedAfter);
  const now = Date.now();
  return (
    Number.isFinite(submittedAt) &&
    submittedAt >= now - 15 * 60_000 &&
    submittedAt <= now + 60_000
  );
};

export async function POST(request: Request) {
  const parsed = await parseJsonBody<ConfirmationBody>(request, "Body must be JSON.");
  if (!parsed.ok) return parsed.response;
  const { body } = parsed;

  const kind = body.kind === undefined ? "token-standard" : body.kind;
  const senderPartyId = readBoundedString(body.senderPartyId);
  const submittedAfter = readBoundedString(body.submittedAfter, 64);

  let expected: LoopDataPurchase;

  if (kind === "legacy") {
    const memberId = readBoundedString(body.memberId);
    const synchronizerId = readBoundedString(body.synchronizerId);
    const trafficBytes =
      typeof body.trafficBytes === "number" &&
      Number.isSafeInteger(body.trafficBytes) &&
      body.trafficBytes > 0
        ? body.trafficBytes
        : null;

    if (
      !senderPartyId ||
      !memberId ||
      !synchronizerId ||
      trafficBytes === null ||
      !submittedAfter ||
      !isValidSubmissionTime(submittedAfter)
    ) {
      return NextResponse.json(
        { ok: false, error: "A complete legacy traffic purchase is required." },
        { status: 400 },
      );
    }

    expected = {
      kind: "legacy",
      senderPartyId,
      memberId,
      synchronizerId,
      trafficBytes,
      submittedAfter,
    };
  } else if (kind === "token-standard") {
    const receiverPartyId = readBoundedString(body.receiverPartyId);
    const amount = readBoundedString(body.amount, 128);
    const memo = readBoundedString(body.memo, 2_048);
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

    if (
      !senderPartyId ||
      !receiverPartyId ||
      !amount ||
      !/^\d+(?:\.\d+)?$/.test(amount) ||
      !memo ||
      !isTrafficPurchaseMemo(memo) ||
      !submittedAfter ||
      !isValidSubmissionTime(submittedAfter) ||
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

    expected = {
      kind: "token-standard",
      senderPartyId,
      receiverPartyId,
      amount,
      memo,
      inputHoldingCids,
      submittedAfter,
    };
  } else {
    return NextResponse.json(
      { ok: false, error: "Unsupported purchase confirmation kind." },
      { status: 400 },
    );
  }

  try {
    const updateId = await findLoopDataPurchaseUpdateId(expected, {
      signal: request.signal,
    });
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
