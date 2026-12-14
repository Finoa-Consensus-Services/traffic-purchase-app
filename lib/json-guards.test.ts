import assert from "node:assert/strict";
import test from "node:test";
import { isRecord, readNumber, readString, readTrimmedString } from "./json-guards";

test("isRecord accepts plain objects and rejects null, arrays, and primitives", () => {
  assert.equal(isRecord({}), true);
  assert.equal(isRecord({ a: 1 }), true);
  assert.equal(isRecord(null), false);
  assert.equal(isRecord([]), false);
  assert.equal(isRecord("text"), false);
  assert.equal(isRecord(42), false);
});

test("readString and readTrimmedString validate non-empty strings", () => {
  assert.equal(readString("abc"), "abc");
  assert.equal(readString("  "), "  ");
  assert.equal(readString(""), null);
  assert.equal(readString(123), null);

  assert.equal(readTrimmedString(" abc "), "abc");
  assert.equal(readTrimmedString("   "), null);
  assert.equal(readTrimmedString(null), null);
});

test("readNumber parses finite numbers and numeric strings", () => {
  assert.equal(readNumber(42), 42);
  assert.equal(readNumber(0), 0);
  assert.equal(readNumber(" 3.14 "), 3.14);
  assert.equal(readNumber(""), null);
  assert.equal(readNumber("   "), null);
  assert.equal(readNumber("nope"), null);
  assert.equal(readNumber(Number.NaN), null);
  assert.equal(readNumber(Number.POSITIVE_INFINITY), null);
});
