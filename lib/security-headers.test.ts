import assert from "node:assert/strict";
import test from "node:test";
import { LEGAL_DOCUMENT_HEADERS, SECURITY_HEADERS } from "./security-headers";

test("SECURITY_HEADERS includes anti-clickjacking, MIME sniffing, referrer, and permissions controls", () => {
  const map = new Map(SECURITY_HEADERS.map((h) => [h.key.toLowerCase(), h.value]));
  assert.equal(map.get("x-content-type-options"), "nosniff");
  assert.equal(map.get("x-frame-options"), "DENY");
  assert.equal(map.get("content-security-policy"), "frame-ancestors 'none'");
  assert.equal(map.get("referrer-policy"), "strict-origin-when-cross-origin");
  assert.match(map.get("permissions-policy") ?? "", /camera=\(\)/);
  assert.match(map.get("permissions-policy") ?? "", /microphone=\(\)/);
  assert.match(map.get("permissions-policy") ?? "", /geolocation=\(\)/);
});

test("LEGAL_DOCUMENT_HEADERS allows same-origin PDF iframe embedding while blocking external framing", () => {
  const map = new Map(LEGAL_DOCUMENT_HEADERS.map((h) => [h.key.toLowerCase(), h.value]));
  assert.equal(map.get("x-content-type-options"), "nosniff");
  assert.equal(map.get("x-frame-options"), "SAMEORIGIN");
  assert.equal(map.get("content-security-policy"), "frame-ancestors 'self'");
  assert.equal(map.get("referrer-policy"), "strict-origin-when-cross-origin");
});
