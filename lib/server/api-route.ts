import { NextResponse } from "next/server";
import { ScanError, isScanProxy } from "@/lib/scan";
import { pickTrafficReceiverPartyId } from "@/lib/purchase/traffic-receiver";

export const MAX_IDENTIFIER_LENGTH = 512;

export function readBoundedString(
  value: unknown,
  maxLength = MAX_IDENTIFIER_LENGTH,
): string | null {
  return typeof value === "string" &&
    value.trim().length > 0 &&
    value.length <= maxLength
    ? value.trim()
    : null;
}

export async function parseJsonBody<T>(
  request: Request,
  errorMessage = "Body must be JSON",
): Promise<{ ok: true; body: T } | { ok: false; response: NextResponse }> {
  try {
    return { ok: true, body: (await request.json()) as T };
  } catch {
    return {
      ok: false,
      response: NextResponse.json({ ok: false, error: errorMessage }, { status: 400 }),
    };
  }
}

export function scanErrorResponse(
  error: unknown,
  fallbackMessage: string,
  options?: { includeProxy?: boolean },
): NextResponse {
  const status = error instanceof ScanError ? error.status : 502;
  const message = error instanceof Error ? error.message : fallbackMessage;
  return NextResponse.json(
    options?.includeProxy
      ? { ok: false, error: message, proxy: isScanProxy() }
      : { ok: false, error: message },
    { status },
  );
}

export function validateTrafficReceiverPartyId(
  receiverPartyId: string,
): NextResponse | null {
  const expectedReceiverPartyId = pickTrafficReceiverPartyId();
  if (receiverPartyId === expectedReceiverPartyId) return null;
  return NextResponse.json(
    {
      ok: false,
      error: `receiverPartyId must match the configured traffic-purchase receiver (${expectedReceiverPartyId}).`,
    },
    { status: 400 },
  );
}
