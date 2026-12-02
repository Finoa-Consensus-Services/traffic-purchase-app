import assert from "node:assert/strict";
import test from "node:test";
import {
  createTimedValaFetch,
  createValaPopupTracker,
  type ValaPopupLike,
} from "@/lib/dapp/vala-popup-guard";

const createPopup = (): ValaPopupLike => {
  const popup: ValaPopupLike = {
    closed: false,
    location: { href: "about:blank" },
    postMessage: () => {},
    close: () => {
      popup.closed = true;
    },
  };
  return popup;
};

test("Vala popup guard navigates only to the configured HTTPS wallet origin", () => {
  const popup = createPopup();
  const tracker = createValaPopupTracker(
    "https://dev.vala-wallet.cc",
    () => popup,
  );
  const guarded = tracker.open("about:blank");
  assert.ok(guarded);

  guarded.location.href = "https://dev.vala-wallet.cc/approve/tx-1";
  assert.equal(popup.location.href, "https://dev.vala-wallet.cc/approve/tx-1");
  assert.throws(
    () => {
      guarded.location.href = "https://attacker.example/approve";
    },
    /unsafe approval URL/,
  );
});

test("Vala popup guard closes every pending about:blank popup", () => {
  const first = createPopup();
  const second = createPopup();
  const popups = [first, second];
  const tracker = createValaPopupTracker(
    "https://dev.vala-wallet.cc",
    () => popups.shift() ?? null,
  );

  tracker.open("about:blank");
  tracker.open("about:blank");
  tracker.closePending();

  assert.equal(first.closed, true);
  assert.equal(second.closed, true);
});

test("Vala prepare requests abort when no approval URL is returned", async () => {
  const hangingFetch: typeof fetch = (_input, init) =>
    new Promise((_resolve, reject) => {
      init?.signal?.addEventListener(
        "abort",
        () => reject(init.signal?.reason ?? new Error("aborted")),
        { once: true },
      );
    });
  const guardedFetch = createTimedValaFetch(hangingFetch, 5);

  await assert.rejects(
    guardedFetch("https://dev.vala-wallet.cc/api/dapp/v1", {
      method: "POST",
      body: JSON.stringify({ method: "prepareExecute" }),
    }),
    /approval link in time/,
  );
});

test("Vala polling requests retain their wallet-managed timeout", async () => {
  let called = false;
  const fetchImpl: typeof fetch = async () => {
    called = true;
    return new Response("{}");
  };
  const guardedFetch = createTimedValaFetch(fetchImpl, 1);

  await guardedFetch("https://dev.vala-wallet.cc/api/dapp/v1", {
    method: "POST",
    body: JSON.stringify({ method: "txChanged" }),
  });

  assert.equal(called, true);
});
