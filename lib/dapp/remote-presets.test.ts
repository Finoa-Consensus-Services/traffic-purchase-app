import assert from "node:assert/strict";
import test from "node:test";
import { DEVNET_REMOTE_PRESETS, remotePresetsForNetwork, type WalletPreset } from "./remote-presets";

const walley = "https://api.dev.walley.cc/api/v0/dapp";
const vala = "https://dev.vala-wallet.cc/api/dapp/v1";

test("devnet lists Walley and Vala and not Cauri", () => {
  assert.deepEqual(
    remotePresetsForNetwork(true).map((preset) => preset.dappApiUrl),
    [walley, vala],
  );
  assert.deepEqual(DEVNET_REMOTE_PRESETS.map((preset) => preset.label), ["Walley", "Vala"]);
  assert.equal(
    remotePresetsForNetwork(true).some((preset) => preset.dappApiUrl.includes("cauri")),
    false,
  );
});

test("mainnet lists no built-in remote gateways", () => {
  assert.deepEqual(remotePresetsForNetwork(false), []);
});

test("a repeated URL keeps the built-in gateway and still adds a new one", () => {
  const extra: WalletPreset[] = [
    { label: "Walley again", dappApiUrl: walley },
    { label: "Custom", dappApiUrl: "https://wallet.example/api/v0/dapp" },
  ];
  const presets = remotePresetsForNetwork(true, extra);
  assert.deepEqual(
    presets.map((preset) => preset.label),
    ["Walley", "Vala", "Custom"],
  );
});
