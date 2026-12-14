import { NextResponse } from "next/server";
import { bearerFrom, isScanProxy, scanBaseUrl } from "@/lib/scan";
import { fetchPricingSnapshot } from "@/lib/purchase/fetch-external-party-config";
import { scanErrorResponse } from "@/lib/server/api-route";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const token = bearerFrom(request);
  try {
    const snapshot = await fetchPricingSnapshot(token);
    return NextResponse.json({
      ok: true,
      scanBaseUrl: scanBaseUrl(),
      proxy: isScanProxy(),
      ...snapshot,
    });
  } catch (error) {
    return scanErrorResponse(error, "Pricing failed", { includeProxy: true });
  }
}
