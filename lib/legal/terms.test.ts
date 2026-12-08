import assert from "node:assert/strict";
import test from "node:test";
import { EXAMPLE_OPERATOR, TERMS_DE, TERMS_EN } from "./terms";

const banned = /finoa|consensus services|\[operator|\[street|\[contact|\[website|\[managing|\[register|\[vat|\[privacy|\[hosting|\[aufsicht|\[datenschutz/i;

test("terms use a fictional example operator", () => {
  assert.equal(EXAMPLE_OPERATOR, "Example Operator GmbH");
  const blob = JSON.stringify([TERMS_DE, TERMS_EN]);
  assert.match(blob, new RegExp(EXAMPLE_OPERATOR));
  assert.doesNotMatch(blob, banned);
  assert.equal(TERMS_DE.sections.length, 13);
  assert.equal(TERMS_EN.sections.length, 13);
  assert.match(TERMS_DE.sections[2]?.paragraphs[0] ?? "", /keine sonstige Vergütung/);
  assert.match(TERMS_EN.sections[2]?.paragraphs[0] ?? "", /no price, fee, commission, spread or other remuneration/);
  assert.match(TERMS_DE.example, /kein echtes Unternehmen/);
  assert.match(TERMS_EN.example, /not a real company/);
});
