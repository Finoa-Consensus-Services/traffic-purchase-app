import assert from "node:assert/strict";
import test from "node:test";
import { extractApiError, isJsonRecord, readJsonBody } from "./http-json";

test("readJsonBody parses valid JSON responses", async () => {
  const response = new Response(JSON.stringify({ ok: true, count: 2 }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
  assert.deepEqual(await readJsonBody(response), { ok: true, count: 2 });
});

test("readJsonBody returns null instead of throwing on HTML gateway error pages", async () => {
  const html =
    "<!DOCTYPE html><html><head><title>502 Bad Gateway</title></head><body>502</body></html>";
  const response = new Response(html, {
    status: 502,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
  assert.equal(await readJsonBody(response), null);
});

test("readJsonBody returns null for empty or truncated bodies", async () => {
  assert.equal(await readJsonBody(new Response("", { status: 503 })), null);
  assert.equal(await readJsonBody(new Response("   ", { status: 200 })), null);
  assert.equal(await readJsonBody(new Response("{truncated", { status: 502 })), null);
});

test("extractApiError returns trimmed API error strings and falls back cleanly", () => {
  assert.equal(
    extractApiError({ ok: false, error: "  Upstream Scan unavailable  " }, "Fallback"),
    "Upstream Scan unavailable",
  );
  assert.equal(extractApiError({ ok: false, error: "   " }, "Fallback"), "Fallback");
  assert.equal(extractApiError(null, "Fallback"), "Fallback");
  assert.equal(extractApiError("<!DOCTYPE html>", "Fallback"), "Fallback");
});

test("isJsonRecord accepts plain objects and rejects null, arrays, and primitives", () => {
  assert.equal(isJsonRecord({ ok: true }), true);
  assert.equal(isJsonRecord(null), false);
  assert.equal(isJsonRecord([]), false);
  assert.equal(isJsonRecord("text"), false);
});
