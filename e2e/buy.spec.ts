import { expect, test, type Page } from "@playwright/test";
import {
  DOMAIN_ID,
  MEMBER_ID,
  SECOND_DOMAIN_ID,
  SECOND_MEMBER_ID,
  SUBMISSION_UUID,
  UPDATE_ID,
  memberFixture,
  mockPurchaseApis,
  pricedQuote,
  tokenStandardPathBody,
  type MemberFixture,
  type PurchaseApiOptions,
} from "./network";
import { installFakeWallet, type FakeWalletOptions } from "./wallet";

const approvedWallet: FakeWalletOptions = {
  decision: "approve",
  balanceCc: 10_000,
};

async function openBuy(
  page: Page,
  members: MemberFixture[],
  wallet: FakeWalletOptions = approvedWallet,
  apis: PurchaseApiOptions = {},
) {
  await installFakeWallet(page.context(), wallet);
  await mockPurchaseApis(page, members, apis);
  await page.goto("/buy");
  await expect(page.getByRole("button", { name: "Find" })).toBeEnabled();
}

async function findValidator(page: Page, query: string) {
  await page.getByLabel("Search for validator").fill(query);
  await page.getByRole("button", { name: "Find" }).click();
}

async function openWalletDialog(page: Page) {
  await page.locator("header").getByRole("button", { name: "Connect wallet", exact: true }).click();
  return page.getByRole("dialog", { name: "Connect wallet", exact: true });
}

async function openLegacyWallets(page: Page) {
  const dialog = await openWalletDialog(page);
  await dialog.getByText("Other connection methods", { exact: true }).click();
  return dialog;
}

async function openConnectedWalletDialog(page: Page, partyName: RegExp = /alice::1220/) {
  const dialog = page.getByRole("dialog", { name: "Wallet", exact: true });
  const walletButton = page.locator("header").getByRole("button", { name: partyName });
  await expect(async () => {
    if (!(await dialog.isVisible())) await walletButton.click();
    await expect(dialog).toBeVisible({ timeout: 500 });
  }).toPass();
  return dialog;
}

async function connectWallet(page: Page) {
  const dialog = await openWalletDialog(page);
  await dialog.getByRole("button", { name: "Connect Wallet", exact: true }).click();
  const partyLayer = page.getByRole("dialog", { name: "Connect Wallet", exact: true });
  await partyLayer.getByRole("button", { name: "Playwright wallet" }).click();
  await expect(page.locator("header").getByRole("button", { name: /alice::1220/ })).toBeVisible();
}

async function confirmLegacyPurchase(page: Page) {
  await page.getByRole("button", { name: "Review" }).click();
  await page.getByRole("button", { name: "Purchase path" }).click();
  await page.getByRole("option", { name: "Legacy BuyMemberTraffic" }).click();
  await page.getByRole("checkbox", { name: "I agree to the Terms" }).check();
  await page.getByRole("checkbox", { name: "I may buy traffic in my jurisdiction." }).check();
  await page.getByRole("button", { name: "Confirm in wallet" }).click();
}

function main(page: Page) {
  return page.locator("#main");
}

async function quoteOneMegabyte(page: Page) {
  await findValidator(page, MEMBER_ID);
  await expect(main(page).getByText("One validator found.")).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Traffic in bytes").fill("1000000");
  await expect(page.getByLabel("Traffic in bytes")).toHaveValue("1,000,000");
  await expect(main(page).getByText("600.00 CC")).toBeVisible();
  await expect(main(page).getByText("60.00 USD", { exact: true })).toBeVisible();
}

test("approved purchase credits traffic", async ({ page }) => {
  await openBuy(page, [memberFixture(MEMBER_ID)]);
  await quoteOneMegabyte(page);
  await connectWallet(page);
  await expect(main(page).getByText(/^Balance /)).toHaveCount(0);
  await expect(page.locator("header").getByText("10,000.00 CC")).toBeVisible();
  await page.getByRole("button", { name: "Review" }).click();
  await expect(page.getByRole("heading", { name: "Review" })).toBeVisible();
  await expect(main(page).getByText("Minimum", { exact: true })).toHaveCount(0);
  await expect(main(page).getByText("12.00 USD (200,000 bytes)")).toHaveCount(0);
  await expect(main(page).getByText("You send")).toBeVisible();
  await expect(main(page).getByText("From wallet")).toBeVisible();
  await expect(main(page).getByText("To validator")).toBeVisible();
  await expect(main(page).getByText("alice:…34ef")).toBeVisible();
  await expect(main(page).getByText(MEMBER_ID).first()).toBeVisible();
  await expect(main(page).getByText("Network", { exact: true })).toBeVisible();
  await expect(main(page).getByText("Canton DevNet", { exact: true })).toBeVisible();
  await expect(main(page).getByText(DOMAIN_ID)).toBeVisible();
  await expect(main(page).getByText(/cannot be refunded or reassigned/)).toBeVisible();
  await expect(main(page).getByText("alice::1220abcd1234ef")).toHaveCount(0);
  await expect(
    main(page).getByText("Token Standard receiver is not configured."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Purchase path" }).click();
  await page.getByRole("option", { name: "Legacy BuyMemberTraffic" }).click();
  await page.getByRole("checkbox", { name: "I agree to the Terms" }).check();
  await page.getByRole("checkbox", { name: "I may buy traffic in my jurisdiction." }).check();
  await page.getByRole("button", { name: "Confirm in wallet" }).click();
  await expect(page.getByRole("heading", { name: "Traffic credited" })).toBeVisible();
  const receiptLink = main(page).getByRole("link", { name: UPDATE_ID });
  await expect(receiptLink).toBeVisible();
  await expect(receiptLink).toHaveAttribute(
    "href",
    `https://lighthouse.cantonloop.com/transactions/${UPDATE_ID}`,
  );

  const prepared = await page.evaluate(
    () =>
      (window as Window & { __playwrightLastPrepare?: { commands?: unknown } })
        .__playwrightLastPrepare,
  );
  expect(JSON.stringify(prepared)).toContain("AmuletRules_BuyMemberTraffic");

  await expect(main(page).getByText("Available")).toBeVisible();
  await expect(main(page).getByText("Allowance")).toBeVisible();
  await page.route("**/api/lookup", async (route) => {
    await route.fulfill({
      json: {
        ok: true,
        members: [
          {
            ...memberFixture(MEMBER_ID, 2_000_000),
            totalPurchased: 1_000_000,
          },
        ],
      },
    });
  });
  await expect(main(page).getByText("2,000,000 bytes").first()).toBeVisible();

  await page.route("**/api/lookup", async (route) => {
    await route.fulfill({
      json: {
        ok: true,
        members: [
          {
            ...memberFixture(MEMBER_ID, 1_222_222),
            totalPurchased: 1_222_222,
          },
        ],
      },
    });
  });
  await page.getByRole("button", { name: "Buy again" }).click();
  await expect(page.getByRole("heading", { name: "Validator", exact: true })).toBeVisible();
  await expect(main(page).getByText("1,222,222 bytes").first()).toBeVisible();
});

test("header actions and progress rail make navigation explicit and safe", async ({
  page,
}) => {
  await openBuy(page, [memberFixture(MEMBER_ID)]);

  await expect(page.locator("header").getByRole("link", { name: "Back to home" })).toHaveAttribute(
    "href",
    "https://devnet.trafficpurchase.cc/",
  );
  const progress = page.getByRole("tablist", { name: "Purchase progress" });
  await expect(progress.getByRole("tab", { name: "Go to Validator step" })).toBeEnabled();
  await expect(progress.getByRole("tab", { name: "Go to Amount step" })).toBeDisabled();
  await expect(progress.getByRole("tab", { name: "Go to Review step" })).toBeDisabled();
  await expect(progress.getByRole("tab", { name: "Go to Done step" })).toBeDisabled();

  await quoteOneMegabyte(page);
  await connectWallet(page);
  await expect(
    page.locator("header").getByRole("button", { name: /Switch wallet.*alice::1220/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Review", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Review" })).toBeVisible();

  await progress.getByRole("tab", { name: "Go to Validator step" }).click();
  await expect(page.getByRole("heading", { name: "Validator", exact: true })).toBeVisible();
  await expect(progress.getByRole("tab", { name: "Go to Review step" })).toBeEnabled();
  await progress.getByRole("tab", { name: "Go to Review step" }).click();
  await expect(page.getByRole("heading", { name: "Review" })).toBeVisible();
});

test("the selected validator stage fits a laptop viewport without page scrolling", async ({
  page,
}) => {
  const longMemberId =
    "PAR::FCS-3::12200fd97276bb4961282ac1452fba42dc15d2a9a42d0141572163b4cb75801f3d63";
  await page.setViewportSize({ width: 1512, height: 820 });
  await openBuy(page, [memberFixture(longMemberId)]);
  await findValidator(page, longMemberId);
  await expect(main(page).getByText("One validator found.")).toBeVisible();

  const dimensions = await page.evaluate(() => {
    const bounds = (selector: string) => {
      const element = document.querySelector(selector);
      if (!element) return null;
      const rect = element.getBoundingClientRect();
      return { bottom: rect.bottom, height: rect.height, top: rect.top };
    };
    return {
      footer: bounds("footer"),
      header: bounds("header"),
      innerHeight: window.innerHeight,
      main: bounds("main"),
      panel: bounds('[role="tabpanel"]'),
      scrollHeight: document.documentElement.scrollHeight,
    };
  });
  expect(
    dimensions.scrollHeight,
    JSON.stringify(dimensions),
  ).toBeLessThanOrEqual(dimensions.innerHeight);
});

test("rejected signature returns to a declined screen", async ({ page }) => {
  await openBuy(page, [memberFixture(MEMBER_ID)], {
    decision: "reject",
    balanceCc: 10_000,
  });
  await quoteOneMegabyte(page);
  await connectWallet(page);
  await confirmLegacyPurchase(page);
  await expect(page.getByRole("heading", { name: "Not approved" })).toBeVisible();
  await expect(main(page).getByText("The transaction was rejected.")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Switch wallet", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Disconnect" })).toBeVisible();
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { name: "Review" })).toBeVisible();
  await expect(main(page).getByText("1,000,000 bytes")).toBeVisible();
});

test("other connection methods grow downward without jumping", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1400 });
  await openBuy(page, [memberFixture(MEMBER_ID)]);
  const dialog = await openWalletDialog(page);
  const valaButton = dialog.getByRole("button", {
    name: /^Vala\s+https:\/\/dev\.vala-wallet\.cc\/api\/dapp\/v1$/,
  });
  await expect(valaButton).not.toBeVisible();

  await dialog.evaluate((el) => Promise.all(el.getAnimations().map((animation) => animation.finished)));

  const motion = await page.evaluate(async () => {
    const dialogEl = document.querySelector("dialog.vt-dialog");
    const summary = dialogEl?.querySelector("summary");
    if (!dialogEl || !summary) return null;
    const before = dialogEl.getBoundingClientRect();
    const toggleBefore = summary.getBoundingClientRect();
    summary.click();
    const waitForGrowth = performance.now() + 900;
    while (performance.now() < waitForGrowth) {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      if (dialogEl.getBoundingClientRect().height > before.height + 1) break;
    }
    const frames: { height: number; top: number; toggle: number; t: number }[] = [];
    const started = performance.now();
    await new Promise<void>((resolve) => {
      const step = () => {
        const box = dialogEl.getBoundingClientRect();
        const toggle = summary.getBoundingClientRect();
        frames.push({
          height: box.height,
          top: box.top,
          toggle: toggle.top,
          t: performance.now() - started,
        });
        if (performance.now() - started < 520) requestAnimationFrame(step);
        else resolve();
      };
      requestAnimationFrame(step);
    });
    return {
      before: { height: before.height, top: before.top, toggle: toggleBefore.top },
      frames,
    };
  });
  if (!motion || motion.frames.length < 3) throw new Error("could not sample the disclosure");

  const late = motion.frames[motion.frames.length - 1];
  expect(late.height).toBeGreaterThan(motion.before.height + 24);
  const early =
    motion.frames.find((frame) => frame.height > motion.before.height + 1) ?? late;
  if (early.height <= motion.before.height + 1) {
    throw new Error("dialog never started growing after opening other connection methods");
  }
  expect(late.height).toBeGreaterThan(early.height + 12);
  for (const frame of motion.frames) {
    if (frame.height <= motion.before.height + 1) continue;
    expect(Math.abs(frame.top - motion.before.top)).toBeLessThan(2);
    expect(Math.abs(frame.toggle - motion.before.toggle)).toBeLessThan(2);
  }
  await expect(valaButton).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Remove Vala" })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Add a wallet" })).toBeVisible();

  await dialog.getByText("Other connection methods", { exact: true }).click();
  await expect(valaButton).not.toBeVisible();
  await expect
    .poll(async () => {
      const box = await dialog.boundingBox();
      if (!box) return Number.POSITIVE_INFINITY;
      return Math.abs(box.height - motion.before.height) + Math.abs(box.y - motion.before.top);
    })
    .toBeLessThan(3);
});

async function acceptAllCookies(page: Page) {
  await page
    .getByRole("region", { name: "Cookie and storage preferences" })
    .getByRole("button", { name: "Accept all" })
    .click();
}

async function seedPreferencesConsent(page: Page) {
  await page.addInitScript(() => {
    const consent = {
      version: 1,
      necessary: true,
      preferences: true,
      updatedAt: "2026-12-14T15:00:00.000Z",
    };
    document.cookie = `traffic-purchase-consent=${encodeURIComponent(JSON.stringify(consent))}; Path=/; Max-Age=31536000; SameSite=Strict`;
  });
}

test("a tall connection list eases up just enough to stay on screen", async ({ page }) => {
  await seedPreferencesConsent(page);
  await page.addInitScript(() => {
    localStorage.setItem(
      "traffic-purchase-saved-wallets",
      JSON.stringify([
        { label: "Walley", dappApiUrl: "https://api.dev.walley.cc/api/v0/dapp" },
        { label: "Vala", dappApiUrl: "https://dev.vala-wallet.cc/api/dapp/v1" },
        { label: "Console Wallet", dappApiUrl: "https://console.example/api/dapp/v1" },
      ]),
    );
  });
  await page.setViewportSize({ width: 1280, height: 640 });
  await openBuy(page, [memberFixture(MEMBER_ID)]);
  const dialog = await openWalletDialog(page);
  await dialog.evaluate((el) => Promise.all(el.getAnimations().map((animation) => animation.finished)));
  await expect
    .poll(() => dialog.locator("details").evaluate((el) => el.textContent ?? ""))
    .toContain("Console Wallet");

  const motion = await page.evaluate(async () => {
    const dialogEl = document.querySelector("dialog.vt-dialog");
    const summary = dialogEl?.querySelector("summary");
    if (!dialogEl || !summary) return null;
    const before = dialogEl.getBoundingClientRect();
    summary.click();
    const frames: { top: number; bottom: number; t: number }[] = [];
    const started = performance.now();
    await new Promise<void>((resolve) => {
      const step = () => {
        const box = dialogEl.getBoundingClientRect();
        frames.push({ top: box.top, bottom: box.bottom, t: performance.now() - started });
        if (performance.now() - started < 520) requestAnimationFrame(step);
        else resolve();
      };
      requestAnimationFrame(step);
    });
    return { beforeTop: before.top, beforeHeight: before.height, frames, viewport: window.innerHeight };
  });
  if (!motion || motion.frames.length < 3) throw new Error("could not sample the disclosure");
  const last = motion.frames[motion.frames.length - 1];
  expect(last.top).toBeLessThan(motion.beforeTop - 12);
  expect(last.bottom).toBeLessThanOrEqual(motion.viewport - 15);
  expect(
    motion.frames.some((frame) => frame.top < motion.beforeTop - 4 && frame.top > last.top + 4),
  ).toBe(true);
  for (let i = 1; i < motion.frames.length; i += 1) {
    const prev = motion.frames[i - 1];
    const curr = motion.frames[i];
    expect(curr.top).toBeLessThanOrEqual(prev.top + 0.5);
    expect(curr.bottom).toBeLessThanOrEqual(motion.viewport - 15);
    const frameSpan = Math.max((curr.t - prev.t) / 16, 1);
    expect(Math.abs(curr.top - prev.top) / frameSpan).toBeLessThan(24);
  }
});

test("wallet dialog stays stable across add-form clamping, idle ticks, collapse, and viewport resize", async ({
  page,
}) => {
  await seedPreferencesConsent(page);
  await page.addInitScript(() => {
    localStorage.setItem(
      "traffic-purchase-saved-wallets",
      JSON.stringify([
        { label: "Walley", dappApiUrl: "https://api.dev.walley.cc/api/v0/dapp" },
        { label: "Vala", dappApiUrl: "https://dev.vala-wallet.cc/api/dapp/v1" },
        { label: "Console Wallet", dappApiUrl: "https://console.example/api/dapp/v1" },
      ]),
    );
  });
  await page.setViewportSize({ width: 1280, height: 640 });
  await openBuy(page, [memberFixture(MEMBER_ID)]);
  const dialog = await openWalletDialog(page);
  await expect(dialog.getByRole("button", { name: "Connect Wallet", exact: true })).toBeEnabled();
  await expect
    .poll(() => dialog.locator("details").evaluate((el) => el.textContent ?? ""))
    .toContain("Console Wallet");
  await dialog.evaluate((el) => Promise.all(el.getAnimations().map((animation) => animation.finished)));

  const collapsed = await dialog.boundingBox();
  if (!collapsed) throw new Error("collapsed dialog missing");

  await dialog.getByText("Other connection methods", { exact: true }).click();
  await expect(dialog.getByRole("button", { name: "Add a wallet" })).toBeVisible();
  await page.waitForTimeout(480);

  const addMotion = await page.evaluate(async () => {
    const dialogEl = document.querySelector("dialog.vt-dialog") as HTMLElement | null;
    const addBtn = dialogEl?.querySelector('button[aria-label="Add a wallet"]') as HTMLElement | null;
    if (!dialogEl || !addBtn) return null;
    addBtn.click();
    const frames: { top: number; height: number; bottom: number }[] = [];
    const started = performance.now();
    await new Promise<void>((resolve) => {
      const step = () => {
        const box = dialogEl.getBoundingClientRect();
        frames.push({ top: box.top, height: box.height, bottom: box.bottom });
        if (performance.now() - started < 520) requestAnimationFrame(step);
        else resolve();
      };
      requestAnimationFrame(step);
    });
    return { frames, viewport: window.innerHeight };
  });
  if (!addMotion) throw new Error("could not sample add-form growth");
  for (const frame of addMotion.frames) {
    expect(frame.bottom).toBeLessThanOrEqual(addMotion.viewport - 15);
  }

  const idleCheck = await page.evaluate(async () => {
    const dialogEl = document.querySelector("dialog.vt-dialog") as HTMLElement | null;
    if (!dialogEl) return null;
    let locked = false;
    const started = performance.now();
    await new Promise<void>((resolve) => {
      const step = () => {
        if (dialogEl.style.height !== "" || dialogEl.style.overflow === "hidden") locked = true;
        if (performance.now() - started < 1250) requestAnimationFrame(step);
        else resolve();
      };
      requestAnimationFrame(step);
    });
    return { locked };
  });
  expect(idleCheck?.locked).toBe(false);

  const closeMotion = await page.evaluate(async () => {
    const dialogEl = document.querySelector("dialog.vt-dialog") as HTMLElement | null;
    const summary = dialogEl?.querySelector("summary") as HTMLElement | null;
    if (!dialogEl || !summary) return null;
    summary.click();
    const frames: { top: number; height: number }[] = [];
    const started = performance.now();
    await new Promise<void>((resolve) => {
      const step = () => {
        const box = dialogEl.getBoundingClientRect();
        frames.push({ top: box.top, height: box.height });
        if (performance.now() - started < 540) requestAnimationFrame(step);
        else resolve();
      };
      requestAnimationFrame(step);
    });
    return frames;
  });
  if (!closeMotion || closeMotion.length < 3) throw new Error("could not sample clamped close");
  for (let i = 1; i < closeMotion.length; i += 1) {
    expect(closeMotion[i].height).toBeLessThanOrEqual(closeMotion[i - 1].height + 0.5);
    expect(closeMotion[i].top).toBeGreaterThanOrEqual(closeMotion[i - 1].top - 0.5);
  }
  await expect
    .poll(async () => {
      const box = await dialog.boundingBox();
      if (!box) return Number.POSITIVE_INFINITY;
      return Math.abs(box.height - collapsed.height) + Math.abs(box.y - collapsed.y);
    })
    .toBeLessThan(3);

  await page.setViewportSize({ width: 1280, height: 820 });
  await dialog.getByText("Other connection methods", { exact: true }).click();
  await page.waitForTimeout(480);
  await page.setViewportSize({ width: 1280, height: 600 });
  await expect
    .poll(async () => {
      const box = await dialog.boundingBox();
      if (!box) return Number.POSITIVE_INFINITY;
      return box.y + box.height;
    })
    .toBeLessThanOrEqual(600 - 15);
  await page.setViewportSize({ width: 1280, height: 1000 });
  await expect
    .poll(async () => {
      const box = await dialog.boundingBox();
      if (!box) return Number.POSITIVE_INFINITY;
      return Math.abs(box.y + box.height / 2 - 500);
    })
    .toBeLessThan(5);
});

test("PartyLayer connect buys traffic and keeps the current wallet list collapsed", async ({ page }) => {
  await openBuy(page, [memberFixture(MEMBER_ID)]);
  await quoteOneMegabyte(page);
  const dialog = await openWalletDialog(page);
  await expect(dialog.getByRole("button", { name: "Playwright wallet" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Connect Wallet", exact: true }).click();
  const partyLayer = page.getByRole("dialog", { name: "Connect Wallet", exact: true });
  await partyLayer.getByRole("button", { name: "Playwright wallet" }).click();
  await expect(page.locator("header").getByRole("button", { name: /alice::1220/ })).toBeVisible();
  await confirmLegacyPurchase(page);
  await expect(page.getByRole("heading", { name: "Traffic credited" })).toBeVisible();
});

test("switching wallets opens PartyLayer directly and keeps the session if cancelled", async ({
  page,
}) => {
  await openBuy(page, [memberFixture(MEMBER_ID)]);
  await quoteOneMegabyte(page);
  await connectWallet(page);

  const connectedDialog = await openConnectedWalletDialog(page);
  await connectedDialog.getByRole("button", { name: "Switch wallet" }).click();

  const switchModal = page.getByRole("dialog", { name: "Connect Wallet", exact: true });
  await expect(switchModal).toBeVisible();
  // Cancelling keeps the current session connected.
  await switchModal.getByRole("button", { name: /close/i }).click();
  await expect(switchModal).toBeHidden();
  await expect(page.locator("header").getByRole("button", { name: /alice::1220/ })).toBeVisible();

  // Switching directly connects through PartyLayer without pre-disconnecting.
  const reopenedDialog = await openConnectedWalletDialog(page);
  await reopenedDialog.getByRole("button", { name: "Switch wallet" }).click();
  const reconnectModal = page.getByRole("dialog", { name: "Connect Wallet", exact: true });
  await reconnectModal.getByRole("button", { name: "Playwright wallet" }).click();

  await expect(page.locator("header").getByRole("button", { name: /alice::1220/ })).toBeVisible();
  await expect(reconnectModal).toBeHidden();
});

test("PartyLayer shows the wallet connection phase when a backend refuses the session", async ({
  page,
}) => {
  await openBuy(page, [memberFixture(MEMBER_ID)], {
    ...approvedWallet,
    connectFailure: true,
  });
  const dialog = await openWalletDialog(page);
  await dialog.getByRole("button", { name: "Connect Wallet", exact: true }).click();
  const partyLayer = page.getByRole("dialog", { name: "Connect Wallet", exact: true });
  await partyLayer.getByRole("button", { name: "Playwright wallet" }).click();

  await expect(page.getByText("Wallet diagnostic")).toHaveCount(0);
  await expect(page.locator("header").getByRole("button", { name: "Connect wallet" })).toBeVisible();
});

test("a declined wallet request stays on the declined screen", async ({ page }) => {
  await openBuy(page, [memberFixture(MEMBER_ID)], {
    decision: "user-rejected",
    balanceCc: 10_000,
  });
  await quoteOneMegabyte(page);
  await connectWallet(page);
  await confirmLegacyPurchase(page);
  await expect(page.getByRole("heading", { name: "Not approved" })).toBeVisible();
  await expect(main(page).getByText("You declined the request in your wallet.")).toBeVisible();
});

test("balance failure can be retried without losing the purchase", async ({ page }) => {
  await openBuy(page, [memberFixture(MEMBER_ID)], {
    decision: "approve",
    balanceCc: 10_000,
    ledgerError: true,
  });
  await quoteOneMegabyte(page);
  await connectWallet(page);
  await expect(main(page).getByText("Ledger temporarily unavailable.")).toBeVisible();

  await page.evaluate(() => {
    const wallet = (
      window as Window & {
        __playwrightWallet?: { ledgerError?: boolean };
      }
    ).__playwrightWallet;
    if (wallet) wallet.ledgerError = false;
  });
  await page.getByRole("button", { name: "Retry balance" }).click();

  await expect(page.locator("header").getByText("10,000.00 CC")).toBeVisible();
  await expect(page.getByLabel("Traffic in bytes")).toHaveValue("1,000,000");
  await expect(page.getByRole("button", { name: "Review" })).toBeEnabled();
});

test("purchase context and path failures expose retry controls", async ({ page }) => {
  const apis: PurchaseApiOptions = {
    purchaseContextError: { status: 503, error: "Purchase context offline" },
    pathStatusError: { status: 503, error: "Purchase path offline" },
  };
  await openBuy(page, [memberFixture(MEMBER_ID)], approvedWallet, apis);
  await quoteOneMegabyte(page);
  await connectWallet(page);
  await page.getByRole("button", { name: "Review" }).click();
  await expect(main(page).getByText("Purchase context offline")).toBeVisible();
  await expect(main(page).getByText("Purchase path offline")).toBeVisible();

  delete apis.purchaseContextError;
  delete apis.pathStatusError;
  await page.getByRole("button", { name: "Retry purchase context" }).click();
  await page.getByRole("button", { name: "Retry purchase path" }).click();

  await expect(main(page).getByText("Purchase context offline")).toHaveCount(0);
  await expect(main(page).getByText("Purchase path offline")).toHaveCount(0);
  await expect(main(page).getByText("1,000,000 bytes")).toBeVisible();
});

test("transfer context failure returns to review and succeeds on retry", async ({ page }) => {
  const apis: PurchaseApiOptions = {
    path: "token-standard",
    transferContextError: { status: 503, error: "Transfer context offline" },
  };
  await openBuy(page, [memberFixture(MEMBER_ID)], approvedWallet, apis);
  await quoteOneMegabyte(page);
  await connectWallet(page);
  await page.getByRole("button", { name: "Review" }).click();
  await page.getByRole("checkbox", { name: "I agree to the Terms" }).check();
  await page.getByRole("checkbox", { name: "I may buy traffic in my jurisdiction." }).check();
  await page.getByRole("button", { name: "Confirm in wallet" }).click();
  await expect(page.getByRole("heading", { name: "Review" })).toBeVisible();
  await expect(main(page).getByText("Transfer context offline")).toBeVisible();

  delete apis.transferContextError;
  await page.getByRole("button", { name: "Retry purchase" }).click();

  await expect(page.getByRole("heading", { name: "Traffic credited" })).toBeVisible();
});

test("an unsupported wallet method stays on the declined screen", async ({ page }) => {
  await openBuy(page, [memberFixture(MEMBER_ID)], {
    decision: "unsupported",
    balanceCc: 10_000,
  });
  await quoteOneMegabyte(page);
  await connectWallet(page);
  await confirmLegacyPurchase(page);
  await expect(page.getByRole("heading", { name: "Not approved" })).toBeVisible();
  await expect(main(page).getByText("This wallet does not support that operation.")).toBeVisible();
});

test("unknown submission reconciles before allowing another purchase", async ({ page }) => {
  await openBuy(page, [memberFixture(MEMBER_ID)], {
    decision: "unknown-error",
    balanceCc: 10_000,
    completionFound: false,
  });
  await quoteOneMegabyte(page);
  await connectWallet(page);
  await confirmLegacyPurchase(page);

  await expect(page.getByRole("heading", { name: "Processing" })).toBeVisible();
  await expect(main(page).getByText(/Submission status is unknown/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Check status" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Start over" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Open wallet settings" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(0);

  await page.evaluate(() => {
    const wallet = (
      window as Window & {
        __playwrightWallet?: { completionFound?: boolean };
      }
    ).__playwrightWallet;
    if (wallet) wallet.completionFound = true;
  });
  await page.getByRole("button", { name: "Check status" }).click();

  await expect(page.getByRole("heading", { name: "Traffic credited" })).toBeVisible();
  const prepareCalls = await page.evaluate(
    () =>
      (
        window as Window & {
          __playwrightRpc?: string[];
        }
      ).__playwrightRpc?.filter((method) => method.startsWith("prepareExecute"))
        .length ?? 0,
  );
  expect(prepareCalls).toBe(1);
});

test("start over acknowledges an unknown submission and returns to the validator step", async ({
  page,
}) => {
  await openBuy(page, [memberFixture(MEMBER_ID)], {
    decision: "unknown-error",
    balanceCc: 10_000,
    completionFound: false,
  });
  await quoteOneMegabyte(page);
  await connectWallet(page);
  await confirmLegacyPurchase(page);

  await expect(page.getByRole("heading", { name: "Processing" })).toBeVisible();
  await page.getByRole("button", { name: "Start over" }).click();

  await expect(page.getByRole("heading", { level: 2, name: "Validator", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Processing" })).toHaveCount(0);
  await expect(main(page).getByText(/Submission status is unknown/)).toHaveCount(0);

  await quoteOneMegabyte(page);
  await page.getByRole("button", { name: "Review" }).click();
  await page.getByRole("checkbox", { name: "I agree to the Terms" }).check();
  await page.getByRole("checkbox", { name: "I may buy traffic in my jurisdiction." }).check();
  await page.getByRole("button", { name: "Confirm in wallet" }).click();
  await expect(page.getByRole("heading", { name: "Processing" })).toBeVisible();
  await expect(main(page).getByText(/Submission status is unknown/)).toBeVisible();

  const prepareCalls = await page.evaluate(
    () =>
      (
        window as Window & {
          __playwrightRpc?: string[];
        }
      ).__playwrightRpc?.filter((method) => method.startsWith("prepareExecute"))
        .length ?? 0,
  );
  expect(prepareCalls).toBe(2);
});

test("the wallet picker hides review errors until it closes", async ({ page }) => {
  await openBuy(page, [memberFixture(MEMBER_ID)], approvedWallet, {
    pathStatusError: { status: 503, error: "Purchase path offline" },
  });
  await quoteOneMegabyte(page);
  await connectWallet(page);
  await page.getByRole("button", { name: "Review" }).click();
  const pathError = main(page).getByText("Purchase path offline");
  await expect(pathError).toBeVisible();

  await page.locator("header").getByRole("button", { name: /alice::1220/ }).click();
  const wallet = page.getByRole("dialog", { name: "Wallet", exact: true });
  await expect(wallet).toBeVisible();
  await expect(pathError).toBeHidden();

  await wallet.getByRole("button", { name: "Switch wallet" }).click();
  await expect(page.getByRole("dialog", { name: "Connect Wallet", exact: true })).toBeVisible();
  await expect(pathError).toBeHidden();

  await page.keyboard.press("Escape");
  await expect(pathError).toBeVisible();
});

test("a dropped wallet on review stays inside the card", async ({ page }) => {
  const party = `splice_traffic-manager::${"1".repeat(64)}abcd`;
  const probeError =
    "Connect a wallet (or set TRAFFIC_PURCHASE_PROBE_SENDER) so path detection can call transfer-factory with a real sender party.";
  await openBuy(page, [memberFixture(MEMBER_ID)], approvedWallet, {
    pathStatusBody: (sender) =>
      sender
        ? tokenStandardPathBody
        : {
            ok: true,
            path: "legacy",
            detail: `Using the reserved traffic-purchase receiver ${party}. See https://docs.canton.network/global-synchronizer/deployment/synchronizer-traffic#buying-traffic-with-a-token-standard-transfer. Transfer factory probe: ${probeError}`,
            receiverPartyId: party,
            transferFactoryAvailable: false,
            transferFactoryProbeError: probeError,
            transferFactoryPathUsed: null,
            tokenStandardAvailable: false,
          },
  });
  await quoteOneMegabyte(page);
  await connectWallet(page);
  await page.getByRole("button", { name: "Review" }).click();
  await expect(page.getByRole("heading", { name: "Review" })).toBeVisible();
  await expect(main(page).getByText(party)).toHaveCount(0);

  await page.locator("header").getByRole("button", { name: /alice::1220/ }).click();
  await page.getByRole("dialog", { name: "Wallet", exact: true }).getByRole("button", { name: "Disconnect" }).click();

  await expect(main(page).getByText("Connect a wallet to use token transfer.")).toBeVisible();
  await expect(main(page).getByText("From wallet")).toBeVisible();
  await expect(main(page).getByText(probeError)).toHaveCount(0);
  await expect(main(page).getByText(party)).toHaveCount(0);
  await expect(main(page).getByRole("button", { name: "Retry transfer factory" })).toHaveCount(0);
  await expect(page.locator("#purchase-step-panel")).toBeVisible();
  const overflow = await page.locator("#purchase-step-panel").evaluate((card) => {
    const summary = card.querySelector("[aria-label='Transfer']");
    if (!(summary instanceof HTMLElement)) return 999;
    return summary.getBoundingClientRect().right - card.getBoundingClientRect().right;
  });
  expect(overflow).toBeLessThanOrEqual(1);
  await expect(main(page).getByRole("button", { name: "Connect wallet", exact: true })).toBeVisible();
});

test("disconnect clears the connected party", async ({ page }) => {
  await openBuy(page, [memberFixture(MEMBER_ID)]);
  await quoteOneMegabyte(page);
  await connectWallet(page);
  await page.locator("header").getByRole("button", { name: /alice::1220/ }).click();
  const dialog = page.getByRole("dialog", { name: "Wallet", exact: true });
  await dialog.getByRole("button", { name: "Disconnect" }).click();
  await expect(page.locator("header").getByRole("button", { name: "Connect wallet", exact: true })).toBeVisible();
  const reconnect = page.getByRole("dialog", { name: "Connect wallet", exact: true });
  await expect(reconnect.getByRole("button", { name: "Connect Wallet", exact: true })).toBeVisible();
  await expect(reconnect.getByRole("button", { name: "Playwright wallet" })).toHaveCount(0);
});

test("the countdown blocks buying until the next CC price and keeps the traffic amount", async ({ page }) => {
  const start = new Date("2026-11-24T15:00:00.000Z").getTime();
  const currentQuote = pricedQuote({
    now: start,
    price: 0.1,
    contractId: "cid-round",
    validForMs: 70_000,
  });
  const nextQuote = pricedQuote({
    now: start + 60_000,
    price: 0.2,
    contractId: "cid-round-next",
    validForMs: 10 * 60 * 1000,
  });
  let released = false;
  await page.clock.install({ time: start });
  await openBuy(page, [memberFixture(MEMBER_ID)], approvedWallet, {
    quote: () => (released ? nextQuote : currentQuote),
    openRoundContractId: () => (released ? "cid-round-next" : "cid-round"),
  });
  await quoteOneMegabyte(page);
  await expect(page.locator("[data-quote-state='ready']")).toBeVisible();

  await page.clock.fastForward(15_000);
  await expect(page.locator("[data-quote-state='warning']")).toBeVisible();
  await expect(main(page).getByText("This CC price updates in under a minute.")).toBeVisible();

  await page.clock.fastForward(45_000);
  await expect(page.locator("[data-quote-state='blocked']")).toBeVisible();
  await expect(main(page).getByText("Buying is paused until the next CC price.")).toBeVisible();
  await expect(main(page).getByRole("button", { name: "Waiting for CC price…" })).toBeDisabled();

  released = true;
  await page.clock.fastForward(3_000);
  await expect(page.locator("[data-quote-state='ready']")).toBeVisible();
  await expect(page.getByLabel("Traffic in bytes")).toHaveValue("1,000,000");
  await expect(main(page).getByText("300.00 CC", { exact: true })).toBeVisible();
  await expect(main(page).locator("[data-cc-refresh='1']")).toHaveText("300.00 CC");
  await expect(main(page).getByText(/Price updated to/)).toHaveCount(0);
  await expect(main(page).getByRole("button", { name: "Connect wallet" })).toBeEnabled();
});

test("a new price shows while buying stays paused, then resumes", async ({ page }) => {
  const start = new Date("2026-11-24T15:00:00.000Z").getTime();
  const currentQuote = pricedQuote({
    now: start,
    price: 0.1,
    contractId: "cid-round",
    validForMs: 20_000,
  });
  const pausedQuote = pricedQuote({
    now: start + 12_000,
    price: 0.2,
    contractId: "cid-round-next",
    validForMs: 4_000,
  });
  const resumedQuote = pricedQuote({
    now: start + 16_000,
    price: 0.2,
    contractId: "cid-round-next",
    validForMs: 10 * 60 * 1000,
  });
  let stage: "current" | "paused" | "resumed" = "current";
  await page.clock.install({ time: start });
  await openBuy(page, [memberFixture(MEMBER_ID)], approvedWallet, {
    quote: () => {
      if (stage === "paused") return pausedQuote;
      if (stage === "resumed") return resumedQuote;
      return currentQuote;
    },
  });
  await quoteOneMegabyte(page);
  await page.clock.fastForward(12_000);
  await expect(main(page).getByRole("button", { name: "Waiting for CC price…" })).toBeDisabled();

  stage = "paused";
  await page.clock.fastForward(3_000);
  await expect(main(page).getByText("300.00 CC", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Traffic in bytes")).toHaveValue("1,000,000");
  await expect(main(page).getByRole("button", { name: "Waiting for CC price…" })).toBeDisabled();

  stage = "resumed";
  await page.clock.fastForward(3_000);
  await expect(page.locator("[data-quote-state='ready']")).toBeVisible();
  await expect(main(page).getByRole("button", { name: "Connect wallet" })).toBeEnabled();
});

test("reload returns to the amount step with the same traffic", async ({ page }) => {
  await openBuy(page, [memberFixture(MEMBER_ID)]);
  await quoteOneMegabyte(page);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Amount" })).toBeVisible();
  await expect(page.getByLabel("Traffic in bytes")).toHaveValue("1,000,000");
  await expect(main(page).getByText("600.00 CC", { exact: true })).toBeVisible();
});

test("reload returns to review with the same traffic", async ({ page }) => {
  await openBuy(page, [memberFixture(MEMBER_ID)]);
  await quoteOneMegabyte(page);
  await connectWallet(page);
  await page.getByRole("button", { name: "Review" }).click();
  await expect(page.getByRole("heading", { name: "Review" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Review" })).toBeVisible();
  await expect(main(page).getByText("600.00 CC", { exact: true })).toBeVisible();
  await expect(main(page).getByText("1,000,000 bytes")).toBeVisible();
  await expect(main(page).getByText(MEMBER_ID).first()).toBeVisible();
});

test("a new round keeps the chosen traffic in traffic, USD, and CC modes", async ({ page }) => {
  let nextRound = false;
  await openBuy(page, [memberFixture(MEMBER_ID)], approvedWallet, {
    quote: () =>
      nextRound
        ? pricedQuote({ price: 0.2, contractId: "cid-round-next" })
        : pricedQuote({ price: 0.1, contractId: "cid-round" }),
    openRoundContractId: () => (nextRound ? "cid-round-next" : "cid-round"),
  });
  await findValidator(page, MEMBER_ID);
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Traffic in bytes").fill("1000000");
  await expect(main(page).getByText("600.00 CC")).toBeVisible();
  await page.getByRole("button", { name: "CC", exact: true }).click();
  await expect(page.getByLabel("Budget in CC")).toHaveValue("600.00");
  await expect(main(page).getByText("1 MB")).toBeVisible();

  await connectWallet(page);
  nextRound = true;
  await page.getByRole("button", { name: "Review" }).click();
  await expect(page.getByRole("heading", { name: "Amount" })).toBeVisible();
  await expect(page.getByLabel("Budget in CC")).toHaveValue("300.00");
  await expect(main(page).getByText("1 MB")).toBeVisible();
  await expect(main(page).locator("[data-cc-refresh='1']")).toHaveText("300.00 CC");
  await expect(main(page).getByText(/Price updated to/)).toHaveCount(0);

  await page.getByRole("button", { name: "USD", exact: true }).click();
  await expect(page.getByLabel("Budget in USD")).toHaveValue("60.00");
  await expect(main(page).getByText("1 MB")).toBeVisible();
  await page.getByRole("button", { name: "Traffic", exact: true }).click();
  await expect(page.getByLabel("Traffic in bytes")).toHaveValue("1,000,000");
  await expect(main(page).getByText("300.00 CC", { exact: true })).toBeVisible();
});

test("missing quote timing blocks the purchase", async ({ page }) => {
  await openBuy(page, [memberFixture(MEMBER_ID)], approvedWallet, {
    quote: {
      snapshotId: "untimed",
      quotedAt: new Date().toISOString(),
      validUntil: null,
      round: null,
    },
  });
  await findValidator(page, MEMBER_ID);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(main(page).getByText("Quote timing is unavailable.")).toBeVisible();
  await expect(main(page).getByRole("button", { name: "Waiting for CC price…" })).toBeDisabled();
});

test("confirm shows a changed CC price instead of submitting it", async ({ page }) => {
  let nextRound = false;
  await openBuy(page, [memberFixture(MEMBER_ID)], approvedWallet, {
    quote: () =>
      nextRound
        ? pricedQuote({ price: 0.2, contractId: "cid-round-next" })
        : pricedQuote({ price: 0.1, contractId: "cid-round" }),
    openRoundContractId: () => (nextRound ? "cid-round-next" : "cid-round"),
  });
  await quoteOneMegabyte(page);
  await connectWallet(page);
  await page.getByRole("button", { name: "Review" }).click();
  await page.getByRole("button", { name: "Purchase path" }).click();
  await page.getByRole("option", { name: "Legacy BuyMemberTraffic" }).click();
  await page.getByRole("checkbox", { name: "I agree to the Terms" }).check();
  await page.getByRole("checkbox", { name: "I may buy traffic in my jurisdiction." }).check();
  await expect(page.getByRole("button", { name: "Confirm in wallet" })).toBeEnabled();

  nextRound = true;
  await page.getByRole("button", { name: "Confirm in wallet" }).click();
  await expect(page.getByRole("heading", { name: "Review" })).toBeVisible();
  await expect(main(page).getByText("300.00 CC", { exact: true })).toBeVisible();
  await expect(main(page).getByText("1,000,000 bytes")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Traffic credited" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Confirm in wallet" })).toBeEnabled();

  await page.getByRole("button", { name: "Confirm in wallet" }).click();
  await expect(page.getByRole("heading", { name: "Traffic credited" })).toBeVisible();
  await expect(main(page).getByText("300.00 CC", { exact: true })).toBeVisible();
  await expect(
    main(page).locator("dt", { hasText: /^Traffic$/ }).locator("..").getByText("1,000,000 bytes"),
  ).toBeVisible();
});

test("a changed mining round returns to review without opening the wallet", async ({ page }) => {
  await openBuy(page, [memberFixture(MEMBER_ID)], approvedWallet, {
    openRoundContractId: "cid-round-other",
  });
  await quoteOneMegabyte(page);
  await connectWallet(page);
  await page.getByRole("button", { name: "Review" }).click();
  await page.getByRole("button", { name: "Purchase path" }).click();
  await page.getByRole("option", { name: "Legacy BuyMemberTraffic" }).click();
  await page.getByRole("checkbox", { name: "I agree to the Terms" }).check();
  await page.getByRole("checkbox", { name: "I may buy traffic in my jurisdiction." }).check();
  await page.getByRole("button", { name: "Confirm in wallet" }).click();
  await expect(page.getByRole("heading", { name: "Review" })).toBeVisible();
  await expect(main(page).getByText("The CC price changed. Review the updated amount.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Not approved" })).toHaveCount(0);
  await expect(main(page).getByRole("button", { name: "Waiting for CC price…" })).toBeDisabled();
});

test("a quote under the minimum stays unchanged and blocks review", async ({ page }) => {
  await openBuy(page, [memberFixture(MEMBER_ID)]);
  await findValidator(page, MEMBER_ID);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByLabel("Traffic in bytes")).toHaveValue("200,000");
  await connectWallet(page);
  await page.getByLabel("Traffic in bytes").fill("1000");
  await expect(page.getByLabel("Traffic in bytes")).toHaveValue("1,000");
  await expect(main(page).getByText("Minimum is 200,000 bytes.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Review" })).toBeDisabled();
  await page.getByLabel("Traffic in bytes").fill("");
  await expect(page.getByRole("button", { name: "Review" })).toBeDisabled();
});

test("two validators require a choice before continue", async ({ page }) => {
  await openBuy(page, [
    memberFixture(MEMBER_ID),
    memberFixture(SECOND_MEMBER_ID),
  ]);
  await findValidator(page, "operator::example");
  await expect(
    main(page).getByText(
      "This account is linked to more than one validator. Choose one.",
    ),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();
  await page.getByRole("radio", { name: SECOND_MEMBER_ID }).check();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Amount" })).toBeVisible();
});

test("a short balance blocks review and names the shortfall", async ({ page }) => {
  await openBuy(page, [memberFixture(MEMBER_ID)], {
    decision: "approve",
    balanceCc: 1,
  });
  await quoteOneMegabyte(page);
  await connectWallet(page);
  await expect(main(page).getByText("Need 599.00 CC more.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Review" })).toBeDisabled();
});

test("an unknown validator stays on the target step", async ({ page }) => {
  await openBuy(page, []);
  await findValidator(page, "PAR::missing");
  await expect(main(page).getByText("No validator found.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();
});

test("a token-standard purchase submits TransferFactory_Transfer", async ({ page }) => {
  await openBuy(page, [memberFixture(MEMBER_ID)], approvedWallet, {
    path: "token-standard",
  });
  await quoteOneMegabyte(page);
  await connectWallet(page);
  await page.getByRole("button", { name: "Review" }).click();
  await expect(main(page).getByText(/Token Standard transfer/)).toHaveCount(0);
  await expect(main(page).getByText(/transfer-factory/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Purchase path" })).toBeVisible();
  await page.getByRole("button", { name: "Purchase path" }).click();
  await page.getByRole("option", { name: "Token transfer" }).click();
  await page.getByRole("checkbox", { name: "I agree to the Terms" }).check();
  await page.getByRole("checkbox", { name: "I may buy traffic in my jurisdiction." }).check();
  await page.getByRole("button", { name: "Confirm in wallet" }).click();
  await expect(page.getByRole("heading", { name: "Traffic credited" })).toBeVisible();

  const prepared = await page.evaluate(
    () =>
      (window as Window & { __playwrightLastPrepare?: { commands?: unknown } })
        .__playwrightLastPrepare,
  );
  const payload = JSON.stringify(prepared);
  expect(payload).toContain("TransferFactory_Transfer");
  expect(payload).toContain("cid-amulet-playwright");
  expect(payload).toContain("splice/memo:");
  expect(payload).toContain(`synchronizer-id=${DOMAIN_ID}`);
  expect(payload).not.toContain("%3A");
  expect(payload).toContain("splice_traffic-manager");
  expect(payload).not.toContain("AmuletRules_BuyMemberTraffic");
});

test("a token-standard purchase completes when the wallet callback hangs", async ({
  page,
}) => {
  await openBuy(
    page,
    [memberFixture(MEMBER_ID)],
    { ...approvedWallet, decision: "hang" },
    {
      path: "token-standard",
      confirmationUpdateId: UPDATE_ID,
    },
  );
  await quoteOneMegabyte(page);
  await connectWallet(page);
  await page.getByRole("button", { name: "Review" }).click();
  await page.getByRole("button", { name: "Purchase path" }).click();
  await page.getByRole("option", { name: "Token transfer" }).click();
  await page.getByRole("checkbox", { name: "I agree to the Terms" }).check();
  await page.getByRole("checkbox", { name: "I may buy traffic in my jurisdiction." }).check();
  await page.getByRole("button", { name: "Confirm in wallet" }).click();

  await expect(page.getByRole("heading", { name: "Traffic credited" })).toBeVisible();
  await expect(main(page).getByRole("link", { name: UPDATE_ID })).toBeVisible();
  expect(
    await page.evaluate(
      () =>
        (window as Window & { __playwrightLastPrepare?: unknown })
          .__playwrightLastPrepare,
    ),
  ).toBeDefined();
});

test("a validator with no traffic left can continue to purchase", async ({ page }) => {
  await openBuy(page, [memberFixture(MEMBER_ID, 0)]);
  await findValidator(page, MEMBER_ID);
  await expect(
    main(page).getByText("No traffic is available on this validator. Continue to purchase more."),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue" })).toBeEnabled();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByLabel("Traffic in bytes")).toBeVisible();
});

test("price estimates explain Canton's protocol CC/USD rate on hover and click", async ({
  page,
}) => {
  await openBuy(page, [memberFixture(MEMBER_ID)]);
  await quoteOneMegabyte(page);

  await expect(main(page).getByText("est.", { exact: true }).first()).toBeVisible();

  const rateInfoButton = main(page).getByRole("button", { name: "About the CC price" });
  await rateInfoButton.click();
  await expect(page.getByRole("tooltip")).toContainText("last 10 seconds");
  await page.keyboard.press("Escape");

  const amountInfoButton = main(page).getByRole("button", {
    name: "About price estimates",
  });
  await expect(amountInfoButton).toBeVisible();

  await amountInfoButton.hover();
  const tooltip = page.getByRole("tooltip");
  await expect(tooltip).toBeVisible();
  await expect(tooltip).toContainText("Super Validator votes");
  await expect(tooltip).toContainText("open mining round");

  await page.mouse.move(0, 0);
  await expect(tooltip).toHaveCount(0);

  await amountInfoButton.click();
  await expect(tooltip).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(tooltip).toHaveCount(0);

  await connectWallet(page);
  await page.getByRole("button", { name: "Review" }).click();
  await expect(page.getByRole("heading", { name: "Review" })).toBeVisible();

  const reviewInfoButton = main(page).getByRole("button", {
    name: "About price estimates",
  });
  await expect(reviewInfoButton).toBeVisible();
  await reviewInfoButton.click();
  await expect(page.getByRole("tooltip")).toBeVisible();
});

test("submission UUID resolves to the ledger update id on the receipt", async ({ page }) => {
  await openBuy(page, [memberFixture(MEMBER_ID)], {
    decision: "approve",
    balanceCc: 10_000,
    reportedUpdateId: SUBMISSION_UUID,
    resolvedUpdateId: UPDATE_ID,
  });
  await quoteOneMegabyte(page);
  await connectWallet(page);
  await page.getByRole("button", { name: "Review" }).click();
  await page.getByRole("button", { name: "Purchase path" }).click();
  await page.getByRole("option", { name: "Legacy BuyMemberTraffic" }).click();
  await page.getByRole("checkbox", { name: "I agree to the Terms" }).check();
  await page.getByRole("checkbox", { name: "I may buy traffic in my jurisdiction." }).check();
  await page.getByRole("button", { name: "Confirm in wallet" }).click();
  await expect(page.getByRole("heading", { name: "Traffic credited" })).toBeVisible();
  const receiptLink = main(page).getByRole("link", { name: UPDATE_ID });
  await expect(receiptLink).toBeVisible();
  await expect(main(page).getByText(SUBMISSION_UUID)).toHaveCount(0);
});

test("USD and CC amount modes convert to traffic and carry through to review", async ({ page }) => {
  await openBuy(page, [memberFixture(MEMBER_ID)]);
  await findValidator(page, MEMBER_ID);
  await page.getByRole("button", { name: "Continue" }).click();

  await page.getByRole("button", { name: "USD", exact: true }).click();
  await page.getByLabel("Budget in USD").fill("60");
  await expect(main(page).getByText("1 MB")).toBeVisible();

  await page.getByRole("button", { name: "CC", exact: true }).click();
  await expect(page.getByLabel("Budget in CC")).toHaveValue("600.00");
  await page.getByLabel("Budget in CC").fill("1200");
  await expect(main(page).getByText("2 MB")).toBeVisible();

  await connectWallet(page);
  await page.getByRole("button", { name: "Review" }).click();
  await expect(page.getByRole("heading", { name: "Review" })).toBeVisible();
  await expect(main(page).getByText("1,200.00 CC")).toBeVisible();
  await expect(main(page).getByText("2 MB")).toBeVisible();
  await expect(main(page).getByText("2,000,000 bytes")).toBeVisible();
});

test("confirm requires both terms and jurisdiction checkboxes", async ({ page }) => {
  await openBuy(page, [memberFixture(MEMBER_ID)]);
  await quoteOneMegabyte(page);
  await connectWallet(page);
  await page.getByRole("button", { name: "Review" }).click();
  await page.getByRole("button", { name: "Purchase path" }).click();
  await page.getByRole("option", { name: "Legacy BuyMemberTraffic" }).click();

  const confirm = page.getByRole("button", { name: "Confirm in wallet" });
  await expect(confirm).toBeDisabled();
  await page.getByRole("checkbox", { name: "I agree to the Terms" }).check();
  await expect(confirm).toBeDisabled();
  await page.getByRole("checkbox", { name: "I may buy traffic in my jurisdiction." }).check();
  await expect(confirm).toBeEnabled();
});

test("review blocks confirm when the refreshed quote fails", async ({ page }) => {
  await openBuy(page, [memberFixture(MEMBER_ID)]);
  await quoteOneMegabyte(page);
  await connectWallet(page);
  await page.getByRole("button", { name: "Review" }).click();
  await expect(page.getByRole("heading", { name: "Review" })).toBeVisible();
  await page.getByRole("button", { name: "Purchase path" }).click();
  await page.getByRole("option", { name: "Legacy BuyMemberTraffic" }).click();
  await page.getByRole("checkbox", { name: "I agree to the Terms" }).check();
  await page.getByRole("checkbox", { name: "I may buy traffic in my jurisdiction." }).check();

  await page.route("**/api/quote*", async (route) => {
    await route.fulfill({
      status: 502,
      json: { ok: false, error: "Upstream Scan unavailable" },
    });
  });

  await page.getByRole("button", { name: "Confirm in wallet" }).click();
  await expect(main(page).getByText("Upstream Scan unavailable")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Review" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Confirm in wallet" })).toBeDisabled();
});

test("switching network clears the previous validator lookup", async ({ page }) => {
  await openBuy(page, [memberFixture(MEMBER_ID)], approvedWallet, {
    quote: {
      domainIds: [DOMAIN_ID, SECOND_DOMAIN_ID],
      defaultDomainId: DOMAIN_ID,
    },
  });
  await acceptAllCookies(page);
  await findValidator(page, MEMBER_ID);
  await expect(main(page).getByText("One validator found.")).toBeVisible();
  await page.getByRole("button", { name: "Network" }).click();
  await page.getByRole("option", { name: SECOND_DOMAIN_ID }).click();
  await expect(main(page).getByText("One validator found.")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();
});

test("disconnected wallet network shows a warning and blocks confirm", async ({ page }) => {
  await openBuy(page, [memberFixture(MEMBER_ID)], {
    decision: "approve",
    balanceCc: 10_000,
    networkConnected: false,
  });
  await quoteOneMegabyte(page);
  await connectWallet(page);
  await expect(
    main(page).getByText("Wallet is not connected to a Canton network (synchronizer offline)."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Review" }).click();
  await page.getByRole("button", { name: "Purchase path" }).click();
  await page.getByRole("option", { name: "Legacy BuyMemberTraffic" }).click();
  await page.getByRole("checkbox", { name: "I agree to the Terms" }).check();
  await page.getByRole("checkbox", { name: "I may buy traffic in my jurisdiction." }).check();
  await expect(page.getByRole("button", { name: "Confirm in wallet" })).toBeDisabled();
});

test("an added wallet stays after reload and can be removed", async ({ page }) => {
  await openBuy(page, [memberFixture(MEMBER_ID)]);
  await acceptAllCookies(page);
  const dialog = await openLegacyWallets(page);
  const valaName = /^Vala\s+https:\/\/dev\.vala-wallet\.cc\/api\/dapp\/v1$/;
  await expect(dialog.getByRole("button", { name: valaName })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Remove Vala" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Add a wallet" }).click();
  await dialog.getByLabel("Wallet label").fill("Custom");
  await dialog.getByLabel("Wallet API URL").fill("https://wallet.example/api/dapp/v1");
  await dialog.getByRole("button", { name: "Add wallet" }).click();
  const customName = /^Custom\s+https:\/\/wallet\.example\/api\/dapp\/v1$/;
  await expect(dialog.getByRole("button", { name: customName })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Remove Custom" })).toBeVisible();

  await page.reload();
  await expect(page.getByRole("button", { name: "Find" })).toBeEnabled();
  const reopened = await openLegacyWallets(page);
  await expect(reopened.getByRole("button", { name: valaName })).toBeVisible();
  await expect(reopened.getByRole("button", { name: customName })).toBeVisible();
  await expect(reopened.getByText("https://wallet.example/api/dapp/v1")).toBeVisible();

  await reopened.getByRole("button", { name: "Remove Custom" }).click();
  await expect(reopened.getByRole("button", { name: /Custom/ })).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole("button", { name: "Find" })).toBeEnabled();
  const cleared = await openLegacyWallets(page);
  await expect(cleared.getByRole("button", { name: valaName })).toBeVisible();
  await expect(cleared.getByRole("button", { name: "Add a wallet" })).toBeVisible();
  await expect(cleared.getByRole("button", { name: /Custom/ })).toHaveCount(0);
});

test("a saved validator stays after reload, can be renamed, reused, and removed", async ({
  page,
}) => {
  await openBuy(page, [memberFixture(MEMBER_ID)]);
  await acceptAllCookies(page);
  await findValidator(page, MEMBER_ID);
  await expect(main(page).getByText("One validator found.")).toBeVisible();
  const allowance = main(page).getByText("Allowance");
  const available = main(page).getByText("Available");
  await expect(allowance).toBeVisible();
  await expect(main(page).getByText("Purchased")).toHaveCount(0);
  await expect(available).toBeVisible();
  const allowanceBox = await allowance.boundingBox();
  const availableBox = await available.boundingBox();
  expect(allowanceBox).not.toBeNull();
  expect(availableBox).not.toBeNull();
  expect(Math.abs(allowanceBox!.y - availableBox!.y)).toBeLessThan(2);
  expect(availableBox!.x).toBeGreaterThan(allowanceBox!.x);
  await expect(main(page).getByText(MEMBER_ID, { exact: true })).toHaveCount(1);

  await page.getByRole("textbox", { name: "Save to address book" }).fill("North");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(main(page).getByText("Saved as North")).toBeVisible();

  await page.reload();
  await expect(page.getByRole("button", { name: "Find" })).toBeEnabled();
  const saved = page.getByRole("list", { name: "Saved validators" });
  await expect(saved.getByRole("button", { name: /^North\b/ })).toBeVisible();

  await saved.getByRole("button", { name: "Edit North" }).click();
  await page.getByRole("textbox", { name: "Name for North" }).fill("North validator");
  await saved.getByRole("button", { name: "Save name for North" }).click();
  await expect(saved.getByRole("button", { name: /^North validator\b/ })).toBeVisible();

  await saved.getByRole("button", { name: /^North validator\b/ }).click();
  await expect(main(page).getByText("One validator found.")).toBeVisible();
  await expect(main(page).getByText("Allowance")).toBeVisible();
  await expect(page.getByLabel("Search for validator")).toHaveValue(MEMBER_ID);

  await saved.getByRole("button", { name: "Remove North validator" }).click();
  await expect(page.getByRole("list", { name: "Saved validators" })).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole("button", { name: "Find" })).toBeEnabled();
  await expect(page.getByRole("list", { name: "Saved validators" })).toHaveCount(0);
  await expect(page.getByLabel("Save to address book")).toBeVisible();
});

test("lookup errors show the cleaned Scan error name", async ({ page }) => {
  await openBuy(page, [], approvedWallet, {
    lookupError: {
      status: 400,
      error:
        'Scan 400 on /v0/domains/x/members/PAR%3A%3A/traffic-status: { "error": "Could not decode member ID: Invalid member" }',
    },
  });
  await findValidator(page, "PAR::");
  await expect(main(page).getByText("Could not decode member ID")).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();
});

test("legal pages publish the M3 imprint, versioned privacy PDF, and TestNet terms notice", async ({
  page,
  request,
}) => {
  await openBuy(page, [memberFixture(MEMBER_ID)]);
  await page.goto("/imprint");
  await expect(page.getByRole("heading", { level: 1, name: "Impressum" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Deutsch" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByText("Finoa Consensus Services GmbH").first()).toBeVisible();
  await expect(page.getByText("HRB 241364 B").first()).toBeVisible();
  await page.getByRole("tab", { name: "English" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Imprint" })).toBeVisible();
  await expect(page.getByText("Information under section 5 DDG.")).toBeVisible();

  await page.goto("/privacy");
  await expect(page.getByRole("heading", { level: 1, name: "Privacy Notice" })).toBeVisible();
  await expect(page.getByText("v1.0", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Open PDF in new tab" })).toHaveAttribute(
    "href",
    "/documents/Validator-Traffic_Privacy-Notice_v1.0.pdf",
  );
  await expect(page.getByRole("link", { name: "Download PDF" })).toHaveAttribute(
    "href",
    "/documents/Validator-Traffic_Privacy-Notice_v1.0.pdf",
  );
  await expect(page.locator("iframe[title='Privacy Notice v1.0 (PDF)']")).toHaveAttribute(
    "src",
    "/documents/Validator-Traffic_Privacy-Notice_v1.0.pdf",
  );
  await expect(page.locator("footer").getByRole("button", { name: "Cookie settings" })).toBeVisible();

  const privacyPdf = await request.get("/documents/Validator-Traffic_Privacy-Notice_v1.0.pdf");
  expect(privacyPdf.status()).toBe(200);
  expect(privacyPdf.headers()["content-type"]).toContain("application/pdf");
  expect(privacyPdf.headers()["x-frame-options"]).toBe("SAMEORIGIN");
  expect(privacyPdf.headers()["content-security-policy"]).toContain("frame-ancestors 'self'");
  expect((await privacyPdf.body()).subarray(0, 5).toString("ascii")).toBe("%PDF-");

  await page.goto("/terms");
  await expect(page.getByRole("heading", { level: 1, name: "Nutzungsbedingungen" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Deutsch" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByText("TestNet-Hinweis")).toBeVisible();
  await page.getByRole("tab", { name: "English" }).click();
  await expect(page.getByText("TestNet notice")).toBeVisible();
  await expect(
    page.getByText("The full MainNet Terms of Use do not apply here."),
  ).toBeVisible();
});

test("testnet host previews the MainNet Terms PDF and MainNet Review copy without the DevNet banner", async ({
  page,
  request,
}) => {
  await page.setExtraHTTPHeaders({
    "x-forwarded-host": "testnet.trafficpurchase.cc",
    "x-forwarded-proto": "https",
  });
  await page.goto("/terms");
  await expect(page.getByRole("heading", { level: 1, name: "Terms of Use" })).toBeVisible();
  await expect(page.getByText("v1.0", { exact: true })).toBeVisible();
  await expect(page.getByText("TestNet-Hinweis")).toHaveCount(0);
  await expect(page.getByText(/Devnet: testing only/i)).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Open PDF in new tab" })).toHaveAttribute(
    "href",
    "/documents/Validator-Traffic_Terms-of-Use_v1.0.pdf",
  );
  await expect(page.locator("iframe[title='Terms of Use v1.0 (PDF)']")).toHaveAttribute(
    "src",
    "/documents/Validator-Traffic_Terms-of-Use_v1.0.pdf",
  );

  const termsPdf = await request.get("/documents/Validator-Traffic_Terms-of-Use_v1.0.pdf");
  expect(termsPdf.status()).toBe(200);
  expect(termsPdf.headers()["content-type"]).toContain("application/pdf");
  expect(termsPdf.headers()["x-frame-options"]).toBe("SAMEORIGIN");
  expect(termsPdf.headers()["content-security-policy"]).toContain("frame-ancestors 'self'");
  expect((await termsPdf.body()).subarray(0, 5).toString("ascii")).toBe("%PDF-");

  await openBuy(page, [memberFixture(MEMBER_ID)]);
  await expect(page.getByText(/Devnet: testing only/i)).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Back to home" })).toHaveAttribute(
    "href",
    "https://testnet.trafficpurchase.cc/",
  );
  await quoteOneMegabyte(page);
  await connectWallet(page);
  await page.getByRole("button", { name: "Review" }).click();
  await expect(main(page).getByText("Canton MainNet", { exact: true })).toBeVisible();
  await expect(
    main(page).getByText(/This purchase spends real Canton Coin \(CC\) on Canton MainNet\./),
  ).toBeVisible();
});

test("sanctions proxy blocks RU, BY, KP, IR, SY with 451 and allows CU and DE", async ({
  request,
}) => {
  for (const country of ["RU", "BY", "KP", "IR", "SY"]) {
    const pageRes = await request.get("/buy", {
      headers: { "cf-ipcountry": country },
    });
    expect(pageRes.status(), `page for ${country}`).toBe(451);
    const apiRes = await request.get("/api/health", {
      headers: { "cf-ipcountry": country },
    });
    expect(apiRes.status(), `api for ${country}`).toBe(451);
  }

  for (const allowed of ["CU", "DE"]) {
    const pageRes = await request.get("/buy", {
      headers: { "cf-ipcountry": allowed },
    });
    expect(pageRes.status(), `page for ${allowed}`).toBe(200);
    const apiRes = await request.get("/api/health", {
      headers: { "cf-ipcountry": allowed },
    });
    expect(apiRes.status(), `api for ${allowed}`).toBe(200);
  }
});

test("cookie consent keeps strictly necessary checked, gates preferences, and clears saved data on revocation", async ({
  page,
}) => {
  await openBuy(page, [memberFixture(MEMBER_ID)]);

  const banner = page.getByRole("region", { name: "Cookie and storage preferences" });
  await expect(banner).toBeVisible();
  await expect(banner.getByRole("button", { name: "Essential only" })).toBeVisible();
  await expect(banner.getByRole("button", { name: "Accept all" })).toBeVisible();
  await expect(banner.getByRole("link", { name: "Privacy" })).toHaveAttribute("href", "/privacy");
  await expect(banner.getByRole("link", { name: "Imprint" })).toHaveAttribute("href", "/imprint");

  await banner.getByRole("button", { name: "Customize settings" }).click();
  const settings = page.getByRole("dialog", { name: "Cookie & storage settings" });
  await expect(settings).toBeVisible();
  const necessaryBox = settings.getByRole("checkbox", { name: "Strictly necessary" });
  const preferencesBox = settings.getByRole("checkbox", { name: "Preferences" });
  await expect(necessaryBox).toBeChecked();
  await expect(necessaryBox).toBeDisabled();
  await expect(preferencesBox).not.toBeChecked();
  await expect(preferencesBox).toBeEnabled();

  await settings.getByRole("button", { name: "Essential only" }).click();
  await expect(settings).toBeHidden();
  await expect(banner).toHaveCount(0);

  await findValidator(page, MEMBER_ID);
  await expect(main(page).getByText("One validator found.")).toBeVisible();
  await page.getByRole("textbox", { name: "Save to address book" }).fill("North");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(main(page).getByText(/Optional Preferences storage is off/)).toBeVisible();
  expect(await page.evaluate(() => document.cookie)).not.toContain("traffic-purchase-validators=");

  const walletDialog = await openLegacyWallets(page);
  await expect(
    walletDialog.getByRole("button", {
      name: /^Vala\s+https:\/\/dev\.vala-wallet\.cc\/api\/dapp\/v1$/,
    }),
  ).toBeVisible();
  await walletDialog.getByRole("button", { name: "Add a wallet" }).click();
  await walletDialog.getByLabel("Wallet label").fill("Custom");
  await walletDialog.getByLabel("Wallet API URL").fill("https://wallet.example/api/dapp/v1");
  await walletDialog.getByRole("button", { name: "Add wallet" }).click();
  await expect(
    walletDialog.getByText(/Preferences storage is off\. Enable it in Cookie settings/),
  ).toBeVisible();
  expect(
    await page.evaluate(() => localStorage.getItem("traffic-purchase-saved-wallets")),
  ).toBeNull();
  await walletDialog.getByRole("button", { name: "Close" }).click();

  await page.reload();
  await expect(page.getByRole("button", { name: "Find" })).toBeEnabled();
  await expect(banner).toHaveCount(0);

  await page.locator("footer").getByRole("button", { name: "Cookie settings" }).click();
  await expect(settings).toBeVisible();
  await expect(necessaryBox).toBeChecked();
  await expect(necessaryBox).toBeDisabled();
  await expect(preferencesBox).not.toBeChecked();
  await preferencesBox.check();
  await settings.getByRole("button", { name: "Save preferences" }).click();
  await expect(settings).toBeHidden();

  await page.getByRole("textbox", { name: "Save to address book" }).fill("North");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(main(page).getByText("Saved as North")).toBeVisible();
  expect(await page.evaluate(() => document.cookie)).toContain("traffic-purchase-validators=");

  const walletDialogEnabled = await openLegacyWallets(page);
  await walletDialogEnabled.getByRole("button", { name: "Add a wallet" }).click();
  await walletDialogEnabled.getByLabel("Wallet label").fill("Custom");
  await walletDialogEnabled
    .getByLabel("Wallet API URL")
    .fill("https://wallet.example/api/dapp/v1");
  await walletDialogEnabled.getByRole("button", { name: "Add wallet" }).click();
  expect(
    await page.evaluate(() => localStorage.getItem("traffic-purchase-saved-wallets")),
  ).toContain("https://wallet.example/api/dapp/v1");
  await walletDialogEnabled.getByRole("button", { name: "Close" }).click();

  await page.locator("footer").getByRole("button", { name: "Cookie settings" }).click();
  await expect(settings).toBeVisible();
  await expect(preferencesBox).toBeChecked();
  await settings.getByRole("button", { name: "Essential only" }).click();
  await expect(settings).toBeHidden();

  await expect(page.getByRole("list", { name: "Saved validators" })).toHaveCount(0);
  expect(await page.evaluate(() => document.cookie)).not.toContain("traffic-purchase-validators=");
  expect(
    await page.evaluate(() => localStorage.getItem("traffic-purchase-saved-wallets")),
  ).toBeNull();
});

test("wallet that submits without returning an update ID finishes via Lighthouse API", async ({
  page,
}) => {
  await openBuy(
    page,
    [memberFixture(MEMBER_ID)],
    {
      ...approvedWallet,
      omitUpdateId: true,
      completionFound: false,
    },
    {
      path: "token-standard",
      confirmationUpdateId: UPDATE_ID,
    },
  );
  await quoteOneMegabyte(page);
  await connectWallet(page);
  await page.getByRole("button", { name: "Review" }).click();
  await page.getByRole("button", { name: "Purchase path" }).click();
  await page.getByRole("option", { name: "Token transfer" }).click();
  await page.getByRole("checkbox", { name: "I agree to the Terms" }).check();
  await page.getByRole("checkbox", { name: "I may buy traffic in my jurisdiction." }).check();
  await page.getByRole("button", { name: "Confirm in wallet" }).click();

  await expect(page.getByRole("heading", { name: "Traffic credited" })).toBeVisible({
    timeout: 15_000,
  });
  await expect(main(page).getByRole("link", { name: UPDATE_ID })).toBeVisible();
  await expect(main(page).getByText(/Submission status is unknown/)).toHaveCount(0);

  // Verify the purchase state machine cleanly resets so a second purchase succeeds.
  await page.getByRole("button", { name: "Buy again" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Validator", exact: true })).toBeVisible();
  await quoteOneMegabyte(page);
  await page.getByRole("button", { name: "Review" }).click();
  await page.getByRole("checkbox", { name: "I agree to the Terms" }).check();
  await page.getByRole("checkbox", { name: "I may buy traffic in my jurisdiction." }).check();
  await page.getByRole("button", { name: "Confirm in wallet" }).click();

  await expect(page.getByRole("heading", { name: "Traffic credited" })).toBeVisible({
    timeout: 15_000,
  });
  await expect(main(page).getByRole("link", { name: UPDATE_ID })).toBeVisible();
});

test("legacy purchase from a wallet without an update ID also finishes via Lighthouse API", async ({
  page,
}) => {
  await openBuy(
    page,
    [memberFixture(MEMBER_ID)],
    {
      ...approvedWallet,
      omitUpdateId: true,
      completionFound: false,
    },
    {
      confirmationUpdateId: UPDATE_ID,
    },
  );
  await quoteOneMegabyte(page);
  await connectWallet(page);
  await confirmLegacyPurchase(page);

  await expect(page.getByRole("heading", { name: "Traffic credited" })).toBeVisible({
    timeout: 15_000,
  });
  await expect(main(page).getByRole("link", { name: UPDATE_ID })).toBeVisible();
});
