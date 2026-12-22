import assert from "node:assert/strict";
import test from "node:test";
import { createTransactionJournal } from "@partylayer/react/journal";
import {
  buildAdditionalPartyLayerAdapters,
  createSavedRemoteWalletAdapter,
  defaultRemoteWallets,
  remoteWalletAdapterId,
} from "./config";

test("remoteWalletAdapterId is deterministic across trailing slashes and case", () => {
  const a = remoteWalletAdapterId("https://Wallet.Example/api/dapp/v1/");
  const b = remoteWalletAdapterId("https://wallet.example/api/dapp/v1");
  assert.equal(a, b);
  assert.match(a, /^remote:/);
});

test("createSavedRemoteWalletAdapter builds a Devnet PartyLayer remote adapter", () => {
  const adapter = createSavedRemoteWalletAdapter(
    "Custom Remote",
    "https://wallet.example/api/dapp/v1",
  );
  assert.equal(String(adapter.walletId), remoteWalletAdapterId("https://wallet.example/api/dapp/v1"));
  assert.equal(adapter.name, "Custom Remote");
});

test("defaultRemoteWallets includes Vala for MainNet, DevNet, and TestNet", () => {
  assert.deepEqual(defaultRemoteWallets("mainnet"), [
    { label: "Vala", dappApiUrl: "https://vala-wallet.cc/api/dapp/v1" },
  ]);
  assert.deepEqual(defaultRemoteWallets("devnet"), [
    { label: "Vala", dappApiUrl: "https://dev.vala-wallet.cc/api/dapp/v1" },
  ]);
  assert.deepEqual(defaultRemoteWallets("testnet"), [
    { label: "Vala", dappApiUrl: "https://dev.vala-wallet.cc/api/dapp/v1" },
  ]);
});

test("buildAdditionalPartyLayerAdapters includes Console, default Vala remote adapter, and env presets", () => {
  const prevGateway = process.env.NEXT_PUBLIC_WALLET_GATEWAY_URL;
  const prevPresets = process.env.NEXT_PUBLIC_WALLET_PRESETS;
  try {
    process.env.NEXT_PUBLIC_WALLET_GATEWAY_URL = "https://gateway.example/api/dapp/v1";
    process.env.NEXT_PUBLIC_WALLET_PRESETS = JSON.stringify([
      { label: "Preset Wallet", dappApiUrl: "https://preset.example/api/dapp/v1" },
      // Duplicate of gateway URL should be deduplicated
      { label: "Dup Gateway", dappApiUrl: "https://gateway.example/api/dapp/v1/" },
      // Duplicate of default Vala URL should be deduplicated
      { label: "Vala dup", dappApiUrl: "https://vala-wallet.cc/api/dapp/v1/" },
    ]);

    const adapters = buildAdditionalPartyLayerAdapters("mainnet");
    const ids = adapters.map((adapter) => String(adapter.walletId));
    assert.equal(ids[0], "console");
    assert.equal(ids.length, 4);
    assert.ok(!ids.includes("vala"));
    assert.ok(ids.includes(remoteWalletAdapterId("https://vala-wallet.cc/api/dapp/v1")));
    assert.ok(ids.includes(remoteWalletAdapterId("https://gateway.example/api/dapp/v1")));
    assert.ok(ids.includes(remoteWalletAdapterId("https://preset.example/api/dapp/v1")));
  } finally {
    if (prevGateway === undefined) delete process.env.NEXT_PUBLIC_WALLET_GATEWAY_URL;
    else process.env.NEXT_PUBLIC_WALLET_GATEWAY_URL = prevGateway;
    if (prevPresets === undefined) delete process.env.NEXT_PUBLIC_WALLET_PRESETS;
    else process.env.NEXT_PUBLIC_WALLET_PRESETS = prevPresets;
  }
});

test("createTransactionJournal persists and restores unknown submission metadata across reloads", () => {
  const backing = new Map<string, string>();
  const storage: Pick<Storage, "getItem" | "setItem" | "removeItem"> = {
    getItem: (key) => backing.get(key) ?? null,
    setItem: (key, value) => {
      backing.set(key, value);
    },
    removeItem: (key) => {
      backing.delete(key);
    },
  };

  const journal1 = createTransactionJournal({
    namespace: "traffic-purchase:devnet",
    storage,
  });
  const now = Date.now();
  journal1.save([
    {
      id: "tx-1",
      walletId: "loop",
      partyId: "alice::1220abcd",
      networkId: "canton:da-devnet",
      status: "unknown",
      commandId: "cmd-123",
      beginExclusive: 42,
      createdAt: now,
      updatedAt: now,
    },
  ]);

  const journal2 = createTransactionJournal({
    namespace: "traffic-purchase:devnet",
    storage,
  });
  const restored = journal2.load();
  assert.equal(restored.length, 1);
  assert.equal(restored[0]?.commandId, "cmd-123");
  assert.equal(restored[0]?.beginExclusive, 42);
  assert.equal(restored[0]?.status, "unknown");
  assert.equal(restored[0]?.restored, true);
});
