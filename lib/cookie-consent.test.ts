import assert from "node:assert/strict";
import test from "node:test";
import {
  COOKIE_CONSENT_COOKIE_NAME,
  COOKIE_CONSENT_VERSION,
  hasPreferencesConsent,
  readCookieConsent,
  writeCookieConsent,
  type ConsentCookieStore,
} from "./cookie-consent";

function memoryCookies(secure = false) {
  let jar = "";
  const writes: string[] = [];
  const store: ConsentCookieStore = {
    secure,
    read: () => jar,
    write(cookie) {
      writes.push(cookie);
      jar = cookie.split(";")[0] ?? "";
      return true;
    },
  };
  return {
    store,
    writes,
    setJar(value: string) {
      jar = value;
    },
  };
}

test("readCookieConsent returns null and preferences are denied by default", () => {
  const cookies = memoryCookies();
  assert.equal(readCookieConsent(cookies.store), null);
  assert.equal(hasPreferencesConsent(cookies.store), false);
});

test("writeCookieConsent stores essential-only choice with Strict attributes", () => {
  const cookies = memoryCookies();
  const fixedDate = new Date("2026-12-14T15:00:00.000Z");
  const record = writeCookieConsent(false, cookies.store, fixedDate);
  assert.deepEqual(record, {
    version: COOKIE_CONSENT_VERSION,
    necessary: true,
    preferences: false,
    updatedAt: "2026-12-14T15:00:00.000Z",
  });
  assert.equal(hasPreferencesConsent(cookies.store), false);
  assert.equal(cookies.writes[0]?.includes(`${COOKIE_CONSENT_COOKIE_NAME}=`), true);
  assert.equal(cookies.writes[0]?.includes("Path=/;"), true);
  assert.equal(cookies.writes[0]?.includes("SameSite=Strict"), true);
  assert.equal(cookies.writes[0]?.includes("Max-Age=31536000"), true);
  assert.equal(cookies.writes[0]?.includes("; Secure"), false);
});

test("writeCookieConsent marks the cookie Secure on HTTPS and enables preferences", () => {
  const cookies = memoryCookies(true);
  const record = writeCookieConsent(true, cookies.store, new Date("2026-12-14T15:05:00.000Z"));
  assert.equal(record?.preferences, true);
  assert.equal(hasPreferencesConsent(cookies.store), true);
  assert.equal(cookies.writes[0]?.includes("; Secure"), true);
});

test("readCookieConsent ignores malformed, outdated, or non-necessary cookies", () => {
  const cookies = memoryCookies();
  cookies.setJar(`${COOKIE_CONSENT_COOKIE_NAME}=%7B`);
  assert.equal(readCookieConsent(cookies.store), null);

  cookies.setJar(
    `${COOKIE_CONSENT_COOKIE_NAME}=${encodeURIComponent(JSON.stringify({
      version: 999,
      necessary: true,
      preferences: true,
      updatedAt: "2026-12-14T15:00:00.000Z",
    }))}`,
  );
  assert.equal(readCookieConsent(cookies.store), null);

  cookies.setJar(
    `${COOKIE_CONSENT_COOKIE_NAME}=${encodeURIComponent(JSON.stringify({
      version: COOKIE_CONSENT_VERSION,
      necessary: false,
      preferences: true,
      updatedAt: "2026-12-14T15:00:00.000Z",
    }))}`,
  );
  assert.equal(readCookieConsent(cookies.store), null);
});

test("a refused cookie write returns null without claiming consent", () => {
  const blocked: ConsentCookieStore = {
    secure: false,
    read: () => "",
    write: () => false,
  };
  assert.equal(writeCookieConsent(true, blocked), null);
  assert.equal(hasPreferencesConsent(blocked), false);
});
