import assert from "node:assert/strict";
import test from "node:test";
import { walletSwitchLeavesReceipt } from "./wallet-switch";

test("a different wallet leaves the receipt", () => {
  assert.equal(walletSwitchLeavesReceipt("alice::1", "bob::2"), true);
});

test("the same wallet stays on the receipt", () => {
  assert.equal(walletSwitchLeavesReceipt("alice::1", "alice::1"), false);
});

test("the disconnect gap does not leave the receipt yet", () => {
  assert.equal(walletSwitchLeavesReceipt("alice::1", ""), false);
  assert.equal(walletSwitchLeavesReceipt(null, "bob::2"), false);
});
