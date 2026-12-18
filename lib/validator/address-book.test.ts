import assert from "node:assert/strict";
import test from "node:test";
import {
  MAX_SAVED_VALIDATORS,
  MAX_VALIDATOR_LABEL_LENGTH,
  VALIDATORS_COOKIE_NAME,
  clearSavedValidators,
  forgetSavedValidator,
  readSavedValidators,
  renameSavedValidator,
  saveValidator,
  savedValidatorsWouldFit,
  type ValidatorCookieStore,
} from "./address-book";

function memoryCookies(secure = false) {
  let jar = "";
  const writes: string[] = [];
  const store: ValidatorCookieStore = {
    secure,
    read: () => jar,
    write(cookie) {
      writes.push(cookie);
      const pair = cookie.split(";")[0] ?? "";
      jar = pair;
      return true;
    },
  };
  return { store, writes, jar: () => jar, setJar: (value: string) => {
    jar = value;
  } };
}

const memberId = "PAR::validator-north-01";

test("saveValidator stores a validator and reads it back", () => {
  const cookies = memoryCookies();
  assert.equal(saveValidator("North", memberId, cookies.store), true);
  assert.deepEqual(readSavedValidators(cookies.store), [
    { label: "North", memberId },
  ]);
  assert.equal(cookies.writes[0]?.includes(`${VALIDATORS_COOKIE_NAME}=`), true);
  assert.equal(cookies.writes[0]?.includes("Path=/;"), true);
  assert.equal(cookies.writes[0]?.includes("SameSite=Strict"), true);
  assert.equal(cookies.writes[0]?.includes("Max-Age=31536000"), true);
  assert.equal(cookies.writes[0]?.includes("Secure"), false);
});

test("a secure page marks the address book cookie Secure", () => {
  const cookies = memoryCookies(true);
  assert.equal(saveValidator("North", memberId, cookies.store), true);
  assert.equal(cookies.writes[0]?.includes("; Secure"), true);
});

test("saveValidator replaces a bare id with its PAR form", () => {
  const cookies = memoryCookies();
  assert.equal(saveValidator("Bare", "1220abc", cookies.store), true);
  assert.equal(saveValidator("Prefixed", "PAR::1220abc", cookies.store), true);
  assert.deepEqual(readSavedValidators(cookies.store), [
    { label: "Prefixed", memberId: "PAR::1220abc" },
  ]);
});

test("renameSavedValidator updates one name and keeps the rest", () => {
  const cookies = memoryCookies();
  saveValidator("North", memberId, cookies.store);
  saveValidator("South", "PAR::validator-south-02", cookies.store);
  assert.equal(renameSavedValidator("validator-north-01", "  North validator  ", cookies.store), true);
  assert.deepEqual(readSavedValidators(cookies.store), [
    { label: "North validator", memberId },
    { label: "South", memberId: "PAR::validator-south-02" },
  ]);
  assert.equal(renameSavedValidator("PAR::missing", "Nope", cookies.store), false);
});

test("forgetSavedValidator removes one validator and leaves the rest", () => {
  const cookies = memoryCookies();
  saveValidator("North", memberId, cookies.store);
  saveValidator("South", "PAR::validator-south-02", cookies.store);
  assert.equal(forgetSavedValidator("PAR::validator-north-01", cookies.store), true);
  assert.deepEqual(readSavedValidators(cookies.store), [
    { label: "South", memberId: "PAR::validator-south-02" },
  ]);
  assert.equal(forgetSavedValidator("PAR::missing", cookies.store), false);
});

test("readSavedValidators drops invalid entries and broken JSON", () => {
  const cookies = memoryCookies();
  cookies.setJar(
    `${VALIDATORS_COOKIE_NAME}=${encodeURIComponent(JSON.stringify([
      { label: "North", memberId },
      { label: "Skip" },
      { label: 12, memberId: "PAR::bad-label" },
      { label: "Also", memberId: "PAR::validator-north-01" },
      "nope",
    ]))}; other=1`,
  );
  assert.deepEqual(readSavedValidators(cookies.store), [
    { label: "North", memberId },
    { label: "PAR::bad-label", memberId: "PAR::bad-label" },
  ]);

  cookies.setJar(`${VALIDATORS_COOKIE_NAME}=%7B`);
  assert.deepEqual(readSavedValidators(cookies.store), []);
});

test("labels are trimmed, capped, and fall back to the readable validator name", () => {
  const cookies = memoryCookies();
  const longLabel = "n".repeat(MAX_VALIDATOR_LABEL_LENGTH + 10);
  assert.equal(saveValidator(`  ${longLabel}  `, memberId, cookies.store), true);
  assert.equal(readSavedValidators(cookies.store)[0]?.label, "n".repeat(MAX_VALIDATOR_LABEL_LENGTH));

  const hashed = `PAR::alpha::${"ab".repeat(8)}`;
  assert.equal(saveValidator("   ", hashed, cookies.store), true);
  assert.deepEqual(readSavedValidators(cookies.store)[1], {
    label: "PAR::alpha",
    memberId: hashed,
  });
});

test("saveValidator refuses a 21st validator", () => {
  const cookies = memoryCookies();
  for (let index = 0; index < MAX_SAVED_VALIDATORS; index += 1) {
    assert.equal(saveValidator(`V${index}`, `PAR::validator-${index}`, cookies.store), true);
  }
  const extra = "PAR::validator-extra";
  assert.equal(savedValidatorsWouldFit(readSavedValidators(cookies.store), "Extra", extra), false);
  assert.equal(saveValidator("Extra", extra, cookies.store), false);
  assert.equal(readSavedValidators(cookies.store).length, MAX_SAVED_VALIDATORS);
  assert.equal(readSavedValidators(cookies.store).some((entry) => entry.memberId === extra), false);
});

test("saveValidator refuses a cookie that would exceed the size cap", () => {
  const cookies = memoryCookies();
  const hugeId = `PAR::${"a".repeat(4000)}`;
  assert.equal(savedValidatorsWouldFit([], "Huge", hugeId), false);
  assert.equal(saveValidator("Huge", hugeId, cookies.store), false);
  assert.deepEqual(readSavedValidators(cookies.store), []);
  assert.equal(cookies.writes.length, 0);
});

test("a refused cookie write leaves the address book unchanged", () => {
  const cookies = memoryCookies();
  saveValidator("North", memberId, cookies.store);
  const blocked: ValidatorCookieStore = {
    secure: false,
    read: () => cookies.jar(),
    write: () => false,
  };
  assert.equal(saveValidator("South", "PAR::validator-south-02", blocked), false);
  assert.deepEqual(readSavedValidators(cookies.store), [
    { label: "North", memberId },
  ]);
});

test("clearSavedValidators expires the address book cookie immediately", () => {
  const cookies = memoryCookies(true);
  saveValidator("North", memberId, cookies.store);
  assert.equal(clearSavedValidators(cookies.store), true);
  assert.equal(cookies.writes.at(-1), `${VALIDATORS_COOKIE_NAME}=; Path=/; Max-Age=0; SameSite=Strict; Secure`);
  assert.deepEqual(readSavedValidators(cookies.store), []);
});
