import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { transportDecision } from "@/lib/https-transport";
import {
  SANCTIONS_BLOCK_HTML,
  SANCTIONS_BLOCK_MESSAGE,
  sanctionsDecision,
} from "@/lib/sanctions";

export function proxy(request: NextRequest) {
  const sanctions = sanctionsDecision(request.headers);
  if (sanctions.blocked) {
    if (request.nextUrl.pathname.startsWith("/api/")) {
      return NextResponse.json(
        { ok: false, error: SANCTIONS_BLOCK_MESSAGE },
        { status: 451, headers: { "Cache-Control": "no-store" } },
      );
    }
    return new NextResponse(SANCTIONS_BLOCK_HTML, {
      status: 451,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  }

  const decision = transportDecision(request);
  if (decision.kind === "redirect") {
    return NextResponse.redirect(decision.url, decision.status);
  }
  const response = NextResponse.next();
  if (decision.kind === "https") {
    response.headers.set("Strict-Transport-Security", decision.hsts);
  }
  return response;
}
