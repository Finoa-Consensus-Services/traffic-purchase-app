import assert from "node:assert/strict";
import test from "node:test";
import {
  SANCTIONED_COUNTRY_CODES,
  isSanctionedCountry,
  sanctionsDecision,
} from "./sanctions";

function headersWithCountry(country: string | null) {
  return {
    get(name: string) {
      return name.toLowerCase() === "cf-ipcountry" ? country : null;
    },
  };
}

test("sanctions block covers exactly Russia, Belarus, North Korea, Iran, and Syria", () => {
  assert.deepEqual([...SANCTIONED_COUNTRY_CODES].sort(), ["BY", "IR", "KP", "RU", "SY"]);

  for (const code of ["RU", "BY", "KP", "IR", "SY", "ru", " by ", "IR, DE"]) {
    assert.equal(isSanctionedCountry(code), true, `expected ${code} to be blocked`);
    assert.equal(sanctionsDecision(headersWithCountry(code)).blocked, true);
  }
});

test("Cuba is NOT blocked under the EU Blocking Statute (Regulation (EC) 2271/96)", () => {
  assert.equal(isSanctionedCountry("CU"), false);
  assert.equal(isSanctionedCountry("cu"), false);
  assert.deepEqual(sanctionsDecision(headersWithCountry("CU")), { blocked: false });
});

test("non-sanctioned countries and missing/unknown headers are allowed", () => {
  for (const code of ["DE", "US", "GB", "CH", "FR", "UA", "XX", "T1", "", null]) {
    assert.equal(isSanctionedCountry(code), false, `expected ${String(code)} to be allowed`);
    assert.deepEqual(sanctionsDecision(headersWithCountry(code)), { blocked: false });
  }
});
