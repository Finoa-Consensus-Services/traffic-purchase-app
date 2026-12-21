import assert from "node:assert/strict";
import test from "node:test";
import {
  clientApiError,
  extractApiError,
  isCloudflareChallengeBody,
  isJsonRecord,
  readJsonBody,
} from "./http-json";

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

test("isCloudflareChallengeBody detects managed-challenge interstitial HTML", () => {
  const html =
    "<!DOCTYPE html><html><head><title>Just a moment...</title></head><body>challenge-platform</body></html>";
  assert.equal(isCloudflareChallengeBody(html), true);
  assert.equal(isCloudflareChallengeBody('{"ok":true}'), false);
  assert.equal(isCloudflareChallengeBody(""), false);
});

test("readJsonBody returns null for a Cloudflare challenge page", async () => {
  const html =
    "<!DOCTYPE html><html><head><title>Just a moment...</title></head><body>cf-browser-verification</body></html>";
  const response = new Response(html, {
    status: 403,
    headers: { "content-type": "text/html; charset=utf-8", "cf-mitigated": "challenge" },
  });
  assert.equal(await readJsonBody(response), null);
});

test("clientApiError asks the user to reload after a Cloudflare challenge page", () => {
  const response = new Response("<!DOCTYPE html><title>Just a moment...</title>", {
    status: 403,
    headers: { "content-type": "text/html; charset=utf-8", "cf-mitigated": "challenge" },
  });
  assert.equal(
    clientApiError(response, null, "Lookup failed"),
    "Cloudflare asked for a browser check. Reload the page and try again.",
  );
});

test("clientApiError keeps the API error string when JSON is present", () => {
  const response = new Response(JSON.stringify({ error: "Unknown validator" }), {
    status: 400,
    headers: { "content-type": "application/json" },
  });
  assert.equal(
    clientApiError(response, { error: "Unknown validator" }, "Lookup failed"),
    "Unknown validator",
  );
});

test("clientApiError uses the fallback for a non-challenge empty body", () => {
  const response = new Response("", {
    status: 503,
    headers: { "content-type": "application/json" },
  });
  assert.equal(clientApiError(response, null, "Lookup failed"), "Lookup failed");
});
