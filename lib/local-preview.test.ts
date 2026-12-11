import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import {
  LOCAL_PREVIEW_CC,
  LOCAL_PREVIEW_PARTY_ID,
  isWalletUrl,
  localPreviewCc,
  localPreviewPartyId,
  safeApprovalUrl,
} from "./local-preview";

const originalCc = process.env.NEXT_PUBLIC_LOCAL_PREVIEW_CC;
const originalParty = process.env.NEXT_PUBLIC_LOCAL_PREVIEW_PARTY_ID;

afterEach(() => {
  if (originalCc === undefined) delete process.env.NEXT_PUBLIC_LOCAL_PREVIEW_CC;
  else process.env.NEXT_PUBLIC_LOCAL_PREVIEW_CC = originalCc;
  if (originalParty === undefined) delete process.env.NEXT_PUBLIC_LOCAL_PREVIEW_PARTY_ID;
  else process.env.NEXT_PUBLIC_LOCAL_PREVIEW_PARTY_ID = originalParty;
});

test("local preview balance and party id stay on the defaults unless overridden", () => {
  delete process.env.NEXT_PUBLIC_LOCAL_PREVIEW_CC;
  delete process.env.NEXT_PUBLIC_LOCAL_PREVIEW_PARTY_ID;
  assert.equal(localPreviewCc(), LOCAL_PREVIEW_CC);
  assert.equal(localPreviewPartyId(), LOCAL_PREVIEW_PARTY_ID);

  process.env.NEXT_PUBLIC_LOCAL_PREVIEW_CC = "1";
  assert.equal(localPreviewCc(), 1);
  process.env.NEXT_PUBLIC_LOCAL_PREVIEW_CC = "nope";
  assert.equal(localPreviewCc(), LOCAL_PREVIEW_CC);

  process.env.NEXT_PUBLIC_LOCAL_PREVIEW_PARTY_ID =
    "lunar::1220ded319589781410ece54e46a37a78eb6877606a9f20d0a6e3343f7abba5f422b";
  assert.equal(
    localPreviewPartyId(),
    "lunar::1220ded319589781410ece54e46a37a78eb6877606a9f20d0a6e3343f7abba5f422b",
  );
  process.env.NEXT_PUBLIC_LOCAL_PREVIEW_PARTY_ID = "not-a-party";
  assert.equal(localPreviewPartyId(), LOCAL_PREVIEW_PARTY_ID);
});

test("a wallet address must be an http(s) URL, and HTTPS-only in production", () => {
  assert.equal(isWalletUrl("https://dev.vala-wallet.cc/api/dapp/v1"), true);
  assert.equal(isWalletUrl("http://localhost:3000/api/dapp/v1"), true);
  assert.equal(isWalletUrl("javascript:alert(1)"), false);
  assert.equal(isWalletUrl("data:text/html,hi"), false);
  assert.equal(isWalletUrl("ftp://wallet.example"), false);
  assert.equal(isWalletUrl("adasaas"), false);
  assert.equal(isWalletUrl(""), false);

  const prevNodeEnv = process.env.NODE_ENV;
  try {
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    assert.equal(isWalletUrl("https://dev.vala-wallet.cc/api/dapp/v1"), true);
    assert.equal(isWalletUrl("http://wallet.example/api/dapp/v1"), false);
    assert.equal(isWalletUrl("http://localhost:3000/api/dapp/v1"), false);
  } finally {
    if (prevNodeEnv === undefined) {
      delete (process.env as Record<string, string | undefined>).NODE_ENV;
    } else {
      (process.env as Record<string, string | undefined>).NODE_ENV = prevNodeEnv;
    }
  }
});

test("safeApprovalUrl allows HTTPS, blocks unsafe schemes and about:blank, and restricts http in production", () => {
  assert.equal(
    safeApprovalUrl(" https://wallet.example/approve?id=1 "),
    "https://wallet.example/approve?id=1",
  );
  assert.equal(safeApprovalUrl("http://localhost:3030/approve"), "http://localhost:3030/approve");
  assert.equal(safeApprovalUrl("http://wallet.example/approve"), null);
  assert.equal(safeApprovalUrl("about:blank"), null);
  assert.equal(safeApprovalUrl("javascript:alert(1)"), null);
  assert.equal(safeApprovalUrl("data:text/html,<script>"), null);
  assert.equal(safeApprovalUrl(""), null);

  const prevNodeEnv = process.env.NODE_ENV;
  try {
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    assert.equal(safeApprovalUrl("http://localhost:3030/approve"), null);
    assert.equal(
      safeApprovalUrl("https://wallet.example/approve"),
      "https://wallet.example/approve",
    );
  } finally {
    if (prevNodeEnv === undefined) {
      delete (process.env as Record<string, string | undefined>).NODE_ENV;
    } else {
      (process.env as Record<string, string | undefined>).NODE_ENV = prevNodeEnv;
    }
  }
});
