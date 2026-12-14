import { NextResponse } from "next/server";
import { fixturePathStatus, uiFixturesEnabled } from "@/lib/server/ui-fixtures";
import { isScanProxy, scanBaseUrl } from "@/lib/scan";
import { resolvePurchasePath } from "@/lib/purchase/resolve-purchase-path";
import {
  MAX_IDENTIFIER_LENGTH,
  scanErrorResponse,
} from "@/lib/server/api-route";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (uiFixturesEnabled()) {
    return NextResponse.json(fixturePathStatus());
  }
  const probeSender = request.headers.get("x-probe-sender")?.trim() || null;
  const synchronizerId =
    new URL(request.url).searchParams.get("synchronizerId")?.trim() || null;
  if (
    (probeSender && probeSender.length > MAX_IDENTIFIER_LENGTH) ||
    (synchronizerId && synchronizerId.length > MAX_IDENTIFIER_LENGTH)
  ) {
    return NextResponse.json(
      {
        ok: false,
        error: `x-probe-sender and synchronizerId must be ${MAX_IDENTIFIER_LENGTH} characters or fewer.`,
        proxy: isScanProxy(),
      },
      { status: 400 },
    );
  }
  try {
    const pathStatus = await resolvePurchasePath({
      probeSenderPartyId: probeSender,
      synchronizerId,
    });
    return NextResponse.json({
      ok: true,
      scanBaseUrl: scanBaseUrl(),
      proxy: isScanProxy(),
      ...pathStatus,
    });
  } catch (error) {
    return scanErrorResponse(error, "Purchase path status failed", {
      includeProxy: true,
    });
  }
}
