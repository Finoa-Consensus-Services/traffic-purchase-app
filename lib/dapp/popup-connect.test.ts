import assert from "node:assert/strict";
import test from "node:test";
import { raceWalletConnect } from "./popup-connect";

const pending = <T>() => {
  let resolve: (value: T) => void = () => {};
  const promise = new Promise<T>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
};

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

test("closing the wallet window ends the attempt and the next one can connect", async () => {
  const first = pending<string>();
  const popup = { closed: false };
  let firstSettled = false;
  void first.promise.then(() => {
    firstSettled = true;
  });
  const abandoned = raceWalletConnect({
    connect: first.promise,
    popup: () => popup,
    pollMs: 5,
    graceMs: 20,
  });

  popup.closed = true;
  assert.deepEqual(await abandoned.promise, { status: "closed" });
  assert.equal(firstSettled, false);

  const retried = raceWalletConnect({
    connect: Promise.resolve("connected"),
    popup: () => ({ closed: false }),
    pollMs: 5,
    graceMs: 20,
  });
  assert.deepEqual(await retried.promise, { status: "settled", value: "connected" });
  first.resolve("late");
});

test("a connect that finishes as the window closes still wins", async () => {
  const connect = pending<string>();
  const popup = { closed: false };
  const attempt = raceWalletConnect({
    connect: connect.promise,
    popup: () => popup,
    pollMs: 5,
    graceMs: 40,
  });

  popup.closed = true;
  await delay(10);
  connect.resolve("ok");
  assert.deepEqual(await attempt.promise, { status: "settled", value: "ok" });
});

test("a window that closes after authentication can still finish connecting", async () => {
  const connect = pending<string>();
  const popup = { closed: false };
  let authenticated = false;
  let settled = false;
  const attempt = raceWalletConnect({
    connect: connect.promise,
    popup: () => popup,
    authenticated: () => authenticated,
    pollMs: 5,
    graceMs: 15,
  });
  const outcome = attempt.promise.then((result) => {
    settled = true;
    return result;
  });

  authenticated = true;
  popup.closed = true;
  await delay(40);
  assert.equal(settled, false);
  connect.resolve("ok");
  assert.deepEqual(await outcome, { status: "settled", value: "ok" });
});

test("a blocked approval url ends the wait before a later close", async () => {
  const approval = pending<string>();
  const popup = { closed: false };
  const attempt = raceWalletConnect({
    connect: pending<string>().promise,
    approval: approval.promise,
    popup: () => popup,
    pollMs: 5,
    graceMs: 20,
  });

  approval.resolve("https://wallet.example/approve");
  assert.deepEqual(await attempt.promise, {
    status: "approval",
    approvalUrl: "https://wallet.example/approve",
  });
});

test("an open wallet window does not end the attempt", async () => {
  const attempt = raceWalletConnect({
    connect: Promise.resolve("ok"),
    popup: () => ({ closed: false }),
    pollMs: 5,
    graceMs: 20,
  });
  assert.deepEqual(await attempt.promise, { status: "settled", value: "ok" });
});
