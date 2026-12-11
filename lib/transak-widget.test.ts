import assert from "node:assert/strict";
import test from "node:test";
import { isAllowedWidgetUrl, isTrustedTransakEvent } from "./transak-widget";

const PAGE = "http://localhost:3107";
const STAGING = "https://global-stg.transak.com/?sessionId=abc";

test("widget URLs are limited to Transak or this app's fixture page", () => {
  assert.equal(isAllowedWidgetUrl(STAGING, PAGE), true);
  assert.equal(isAllowedWidgetUrl("https://global.transak.com/?sessionId=1", PAGE), true);
  assert.equal(isAllowedWidgetUrl("http://global-stg.transak.com/", PAGE), false);
  assert.equal(isAllowedWidgetUrl("https://evil.example/widget", PAGE), false);
  assert.equal(isAllowedWidgetUrl(`${PAGE}/onramp-fixture`, PAGE), true);
  assert.equal(isAllowedWidgetUrl("http://evil.example/onramp-fixture", PAGE), false);
  assert.equal(isAllowedWidgetUrl("not a url", PAGE), false);
});

test("events are trusted only from the embedded widget origin", () => {
  assert.equal(
    isTrustedTransakEvent({
      eventOrigin: "https://global-stg.transak.com",
      widgetUrl: STAGING,
      pageOrigin: PAGE,
    }),
    true,
  );
  assert.equal(
    isTrustedTransakEvent({
      eventOrigin: "http://localhost:3107",
      widgetUrl: STAGING,
      pageOrigin: PAGE,
    }),
    false,
  );
  assert.equal(
    isTrustedTransakEvent({
      eventOrigin: "https://evil.example",
      widgetUrl: "https://evil.example/widget",
      pageOrigin: PAGE,
    }),
    false,
  );
  assert.equal(
    isTrustedTransakEvent({
      eventOrigin: PAGE,
      widgetUrl: `${PAGE}/onramp-fixture`,
      pageOrigin: PAGE,
    }),
    true,
  );
  assert.equal(
    isTrustedTransakEvent({
      eventOrigin: "https://global.transak.com",
      widgetUrl: STAGING,
      pageOrigin: PAGE,
    }),
    false,
  );
});
