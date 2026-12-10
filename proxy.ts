import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { transportDecision } from "@/lib/https-transport";

export function proxy(request: NextRequest) {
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
