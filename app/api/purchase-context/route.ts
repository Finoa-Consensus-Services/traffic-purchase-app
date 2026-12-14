import { NextResponse } from "next/server";
import { fixturePurchaseContext, uiFixturesEnabled } from "@/lib/server/ui-fixtures";
import { bearerFrom, scanBaseUrl } from "@/lib/scan";
import { fetchPurchaseContext } from "@/lib/purchase/fetch-scan-context";
import {
  MAX_IDENTIFIER_LENGTH,
  scanErrorResponse,
} from "@/lib/server/api-route";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (uiFixturesEnabled()) {
    return NextResponse.json(fixturePurchaseContext());
  }
  const token = bearerFrom(request);
  const synchronizerId =
    new URL(request.url).searchParams.get("synchronizerId")?.trim() || null;
  if (synchronizerId && synchronizerId.length > MAX_IDENTIFIER_LENGTH) {
    return NextResponse.json(
      {
        ok: false,
        error: `synchronizerId must be ${MAX_IDENTIFIER_LENGTH} characters or fewer.`,
      },
      { status: 400 },
    );
  }
  try {
    const context = await fetchPurchaseContext(token, { synchronizerId });
    return NextResponse.json({
      ok: true,
      scanBaseUrl: scanBaseUrl(),
      context,
    });
  } catch (error) {
    return scanErrorResponse(error, "Purchase context failed");
  }
}
