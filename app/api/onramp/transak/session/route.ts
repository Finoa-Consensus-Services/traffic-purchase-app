import { NextResponse } from "next/server";
import { uiFixturesEnabled } from "@/lib/server/ui-fixtures";
import {
  clientIpFromRequest,
  createWidgetSession,
  parsePartyId,
  parseTopUpCc,
  transakConfigured,
} from "@/lib/server/transak";

export const dynamic = "force-dynamic";

function jsonError(error: string, status: number) {
  return NextResponse.json({ ok: false, error }, { status });
}

export async function GET() {
  return NextResponse.json({
    enabled: transakConfigured() || uiFixturesEnabled(),
  });
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError("Invalid JSON", 400);
  }
  if (typeof body !== "object" || body === null) {
    return jsonError("Invalid JSON", 400);
  }
  const record = body as { partyId?: unknown; ccAmount?: unknown };
  const partyId = parsePartyId(record.partyId);
  const ccAmount = parseTopUpCc(record.ccAmount);
  if (!partyId || ccAmount === null) {
    return jsonError("A party id and a positive CC amount are required", 400);
  }

  if (!transakConfigured()) {
    if (uiFixturesEnabled()) {
      const widgetUrl = new URL("/onramp-fixture", request.url);
      widgetUrl.search = "";
      return NextResponse.json({ ok: true, widgetUrl: widgetUrl.toString() });
    }
    return jsonError("Transak is not configured", 503);
  }

  const userIp =
    clientIpFromRequest(request) ??
    (process.env.NODE_ENV === "production" ? null : "127.0.0.1");
  if (!userIp) return jsonError("A user IP is required", 400);

  const referrerDomain =
    process.env.NEXT_PUBLIC_APP_ORIGIN?.trim().replace(/\/$/, "") ||
    new URL(request.url).origin;

  try {
    const session = await createWidgetSession({
      partyId,
      ccAmount,
      userIp,
      referrerDomain,
    });
    return NextResponse.json({ ok: true, widgetUrl: session.widgetUrl });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Transak session request failed";
    const status = message === "Transak is not configured" ? 503 : 502;
    return jsonError(message, status);
  }
}
