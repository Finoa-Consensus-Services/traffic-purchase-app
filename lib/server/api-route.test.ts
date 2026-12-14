import assert from "node:assert/strict";
import test from "node:test";
import { ScanError } from "@/lib/scan";
import {
  MAX_IDENTIFIER_LENGTH,
  parseJsonBody,
  readBoundedString,
  scanErrorResponse,
  validateTrafficReceiverPartyId,
} from "./api-route";
import { pickTrafficReceiverPartyId } from "@/lib/purchase/traffic-receiver";

test("readBoundedString trims valid strings and enforces max length", () => {
  assert.equal(readBoundedString(" alice::1220 "), "alice::1220");
  assert.equal(readBoundedString("   "), null);
  assert.equal(readBoundedString("a".repeat(MAX_IDENTIFIER_LENGTH)), "a".repeat(MAX_IDENTIFIER_LENGTH));
  assert.equal(readBoundedString("a".repeat(MAX_IDENTIFIER_LENGTH + 1)), null);
  assert.equal(readBoundedString("abcd", 3), null);
});

test("parseJsonBody parses JSON and returns 400 NextResponse on invalid JSON", async () => {
  const ok = await parseJsonBody<{ a: number }>(
    new Request("http://localhost/test", { method: "POST", body: JSON.stringify({ a: 1 }) }),
  );
  assert.equal(ok.ok, true);
  if (ok.ok) assert.deepEqual(ok.body, { a: 1 });

  const bad = await parseJsonBody(
    new Request("http://localhost/test", { method: "POST", body: "{not json" }),
    "Custom error",
  );
  assert.equal(bad.ok, false);
  if (!bad.ok) {
    assert.equal(bad.response.status, 400);
    assert.deepEqual(await bad.response.json(), { ok: false, error: "Custom error" });
  }
});

test("scanErrorResponse maps ScanError status and defaults unknown errors to 502", async () => {
  const upstream = scanErrorResponse(new ScanError(503, "Unavailable"), "Fallback", {
    includeProxy: true,
  });
  assert.equal(upstream.status, 503);
  const body = (await upstream.json()) as { ok: boolean; error: string; proxy: boolean };
  assert.equal(body.ok, false);
  assert.equal(body.error, "Unavailable");
  assert.equal(typeof body.proxy, "boolean");

  const unknown = scanErrorResponse("boom", "Fallback");
  assert.equal(unknown.status, 502);
  assert.deepEqual(await unknown.json(), { ok: false, error: "Fallback" });
});

test("validateTrafficReceiverPartyId accepts configured receiver and rejects mismatches", async () => {
  assert.equal(validateTrafficReceiverPartyId(pickTrafficReceiverPartyId()), null);
  const mismatch = validateTrafficReceiverPartyId("other::1220");
  assert.ok(mismatch);
  assert.equal(mismatch.status, 400);
});
