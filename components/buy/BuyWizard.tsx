"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import {
  formatBytes,
  formatCc,
  formatGroupedAmount,
  formatTrafficMb,
  formatUsd,
  parseAmount,
  shortParty,
} from "@/lib/amount-format";
import {
  coversMinimumPurchaseUsd,
  minimumPurchaseUsd,
  purchaseMinBytes,
  quoteFromBytes,
  quoteFromCc,
  quoteFromUsd,
  type TrafficQuote,
  type TrafficRates,
} from "@/lib/pricing";
import { purchaseConfirmReady } from "@/lib/jurisdiction";
import { QUOTE_ROUND_CHANGED, useTrafficPurchase } from "@/hooks/useTrafficPurchase";
import {
  quoteAllowsSubmission,
  quoteClock,
  quoteStatusMessage,
  type QuoteRound,
} from "@/lib/purchase/quote-validity";
import { SiteFooter } from "@/components/site/SiteFooter";
import { useCookieConsent } from "@/components/site/CookieConsent";
import { COOKIE_CONSENT_EVENT, hasPreferencesConsent } from "@/lib/cookie-consent";
import { Assembly, type AssemblyMode } from "@/components/buy/Assembly";
import { useSmoothSize } from "@/components/buy/useSmoothSize";
import { NetworkMenu } from "@/components/buy/NetworkMenu";
import { PathMenu } from "@/components/buy/PathMenu";
import { CC_RATE_NOTE, EstimateTag, PriceEstimateInfo } from "@/components/buy/PriceEstimateInfo";
import { AnimatedBytes, AnimatedCc } from "@/components/buy/AnimatedCc";
import { ghostButton, primaryButton, secondaryButton } from "@/components/buy/button-classes";
import { OpenWalletLink } from "@/components/buy/OpenWalletLink";
import { QuoteCountdown } from "@/components/buy/QuoteCountdown";
import { SavedValidatorList } from "@/components/buy/SavedValidatorList";
import { WalletDialog } from "@/components/buy/WalletDialog";
import { lighthousePartyUrl, lighthouseTransactionUrl } from "@/lib/lighthouse";
import { isCantonUpdateId } from "@partylayer/core";
import { readBrowserBuyDraft, writeBrowserBuyDraft, type BuyDraft } from "@/lib/purchase/buy-draft";
import { walletSwitchLeavesReceipt } from "@/lib/purchase/wallet-switch";
import { uiErrorName } from "@/lib/ui-error-name";
import { useDappContext } from "@/components/DappProvider";
import { useAppHomeHref, useDisplayNetwork } from "@/components/AppNetworkProvider";
import {
  appNetworkLabel,
  reviewFinalityNotice,
} from "@/lib/app-network";
import {
  forgetSavedValidator,
  readSavedValidators,
  renameSavedValidator,
  saveValidator,
  savedValidatorsWouldFit,
  validatorName,
  type SavedValidator,
} from "@/lib/validator/address-book";
import { normalizeMemberId } from "@/lib/validator/normalize-member-id";

type Step = "target" | "quote" | "review" | "processing" | "rejected" | "complete";
type AmountMode = "bytes" | "usd" | "cc";
type RailStep = "target" | "quote" | "review" | "complete";

type QuoteResponse = {
  ok: true;
  proxy: boolean;
  scanBaseUrl: string;
  fees: { extraTrafficPriceUsdPerMb: number; minTopupBytes: number };
  rates: TrafficRates;
  snapshotId: string;
  quotedAt: string;
  validUntil: string | null;
  round: QuoteRound | null;
  domainIds: string[];
  defaultDomainId: string | null;
  fixture?: boolean;
};

type MemberTraffic = {
  memberId: string;
  totalConsumed: number;
  totalLimit: number;
  totalPurchased: number;
  availableBytes: number;
};

function quoteForMode(mode: AmountMode, value: number, rates: TrafficRates): TrafficQuote {
  switch (mode) {
    case "bytes":
      return quoteFromBytes(value, rates);
    case "usd":
      return quoteFromUsd(value, rates);
    case "cc":
      return quoteFromCc(value, rates);
    default: {
      const exhaustive: never = mode;
      return exhaustive;
    }
  }
}

function isQuoteResponse(value: unknown): value is QuoteResponse {
  if (typeof value !== "object" || value === null || !("ok" in value) || value.ok !== true) {
    return false;
  }
  if (!("rates" in value) || !("snapshotId" in value) || typeof value.snapshotId !== "string") {
    return false;
  }
  if (!("quotedAt" in value) || typeof value.quotedAt !== "string") return false;
  return "validUntil" in value && (value.validUntil === null || typeof value.validUntil === "string");
}

async function requestQuote(senderPartyId?: string): Promise<QuoteResponse> {
  const params = new URLSearchParams();
  if (senderPartyId) params.set("senderPartyId", senderPartyId);
  const response = await fetch(
    params.size > 0 ? `/api/quote?${params.toString()}` : "/api/quote",
  );
  const body: unknown = await response.json();
  if (!response.ok || !isQuoteResponse(body)) {
    const message =
      typeof body === "object" && body !== null && "error" in body && typeof body.error === "string"
        ? body.error
        : "The network quote is unavailable.";
    throw new Error(message === "fetch failed" ? "The network quote is unavailable." : message);
  }
  return body;
}

function quoteIdentityOf(body: QuoteResponse) {
  return [
    body.round?.contractId ?? "",
    body.snapshotId,
    body.validUntil ?? "",
    body.rates.amuletPriceUsd,
    body.rates.extraTrafficPriceUsdPerMb,
  ].join(":");
}

const RAIL: readonly RailStep[] = ["target", "quote", "review", "complete"];
const RAIL_LABEL = { target: "Validator", quote: "Amount", review: "Review", complete: "Done" };

function railStepFor(step: Step): RailStep {
  if (step === "processing" || step === "rejected") return "review";
  return step;
}

const ADDRESS_BOOK_FULL = "Address book is full";
const ADDRESS_BOOK_UNAVAILABLE = "Could not save to this browser";
const ADDRESS_BOOK_CONSENT_REQUIRED =
  "Optional Preferences storage is off. Enable it in Cookie settings to save validators.";

export function BuyWizard() {
  const appNetwork = useDisplayNetwork();
  const homeHref = useAppHomeHref();
  const { primaryAccount: walletPrimaryAccount } = useDappContext();
  const { preferencesAllowed, openSettings: openCookieSettings } = useCookieConsent();
  const { ref: windowRef } = useSmoothSize<HTMLDivElement>();
  const [restored] = useState<BuyDraft | null>(() => readBrowserBuyDraft());
  const [quote, setQuote] = useState<QuoteResponse | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [domainId, setDomainId] = useState(restored?.domainId ?? "");
  const [lookupQuery, setLookupQuery] = useState(restored?.lookupQuery ?? "");
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupMessage, setLookupMessage] = useState("");
  const [members, setMembers] = useState<MemberTraffic[]>(restored?.members ?? []);
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(restored?.selectedMemberId ?? null);
  const [savedValidators, setSavedValidators] = useState<SavedValidator[]>(() =>
    hasPreferencesConsent() ? readSavedValidators() : [],
  );
  const [saveLabel, setSaveLabel] = useState("");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [lookingUp, setLookingUp] = useState(false);
  const [proxy, setProxy] = useState(false);
  const [step, setStep] = useState<Step>(restored?.step ?? "target");
  const stepRef = useRef(step);
  useEffect(() => {
    stepRef.current = step;
  }, [step]);
  const [furthestRailIndex, setFurthestRailIndex] = useState(() =>
    RAIL.indexOf(railStepFor(restored?.step ?? "target")),
  );
  const [mode, setMode] = useState<AmountMode>(restored?.mode ?? "bytes");
  const [rawAmount, setRawAmount] = useState(restored?.rawAmount ?? "");
  const [requestedBytes, setRequestedBytes] = useState<number | null>(restored?.requestedBytes ?? null);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [nowLocalMs, setNowLocalMs] = useState(() => Date.now());
  const [quoteRefreshError, setQuoteRefreshError] = useState<string | null>(null);
  const [roundBlocked, setRoundBlocked] = useState(false);
  const [reviewChecked, setReviewChecked] = useState(false);
  const [walletOpen, setWalletOpen] = useState(false);
  const closeWallet = useCallback(() => setWalletOpen(false), []);
  const [agreed, setAgreed] = useState(false);
  const [jurisdictionConfirmed, setJurisdictionConfirmed] = useState(false);
  const [checkingPrice, setCheckingPrice] = useState(false);
  const [priceError, setPriceError] = useState<string | null>(null);
  const confirmAfterAssert = useRef(false);
  const [priceAssertion, setPriceAssertion] = useState<{ ok: boolean } | null>(null);
  const [priceRefresh, setPriceRefresh] = useState(0);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const body = await requestQuote(walletPrimaryAccount?.partyId);
        if (cancelled) return;
        const serverNow = Date.parse(body.quotedAt);
        if (Number.isFinite(serverNow)) setServerOffsetMs(serverNow - Date.now());
        const minimum = purchaseMinBytes(body.rates.minTopupBytes);
        setQuote(body);
        setProxy(body.proxy);
        setDomainId((current) => current || (body.defaultDomainId ?? body.domainIds[0] ?? ""));
        setRequestedBytes((current) => current ?? minimum);
        setRawAmount((current) =>
          current ? current : formatGroupedAmount(String(minimum)),
        );
      } catch (error) {
        if (!cancelled) {
          const message = error instanceof Error ? error.message : "Quote failed";
          setQuoteError(
            message === "fetch failed" ? "The network quote is unavailable." : message,
          );
        }
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [walletPrimaryAccount?.partyId]);

  useEffect(() => {
    const id = window.setInterval(() => setNowLocalMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    setSaveLabel(selectedMemberId ? validatorName(selectedMemberId) : "");
    setSaveError(null);
  }, [selectedMemberId]);

  useEffect(() => {
    writeBrowserBuyDraft({
      step: step === "processing" ? "review" : step,
      domainId,
      lookupQuery,
      members,
      selectedMemberId,
      mode,
      rawAmount,
      requestedBytes,
    });
  }, [domainId, lookupQuery, members, mode, rawAmount, requestedBytes, selectedMemberId, step]);

  async function onLookup(query: string = lookupQuery) {
    const nextQuery = query.trim();
    if (query !== lookupQuery) setLookupQuery(query);
    setLookingUp(true);
    setFurthestRailIndex(0);
    setLookupError(null);
    setAgreed(false);
    setJurisdictionConfirmed(false);
    try {
      const response = await fetch("/api/lookup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ query: nextQuery, domainId }),
      });
      const body = (await response.json()) as
        | { ok: true; members: MemberTraffic[] }
        | { error?: string };
      if (!response.ok || !("ok" in body) || !body.ok) {
        throw new Error("error" in body && body.error ? body.error : "Lookup failed");
      }
      setMembers(body.members);
      setSelectedMemberId(body.members.length === 1 ? body.members[0].memberId : null);
      setLookupMessage(
        body.members.length > 1
          ? "This account is linked to more than one validator. Choose one."
          : body.members.length === 1
            ? "One validator found."
            : "No validator found.",
      );
    } catch (error) {
      setMembers([]);
      setSelectedMemberId(null);
      setLookupMessage("");
      setLookupError(error instanceof Error ? error.message : "Lookup failed");
    } finally {
      setLookingUp(false);
    }
  }

  const amountQuote = useMemo(() => {
    if (!quote || requestedBytes == null || !Number.isFinite(requestedBytes) || requestedBytes <= 0) {
      return null;
    }
    return quoteFromBytes(requestedBytes, quote.rates);
  }, [quote, requestedBytes]);
  const payCc = amountQuote?.cc ?? 0;
  const payUsd = amountQuote?.usd ?? 0;
  const [creditedTraffic, setCreditedTraffic] = useState<{
    allowance: number;
    available: number;
    confirmed: boolean;
    reveal: number;
  } | null>(null);
  const trafficBaselineRef = useRef<{
    memberId: string;
    limit: number;
    bought: number;
  } | null>(null);

  useEffect(() => {
    if (step !== "complete" || !selectedMemberId || !amountQuote) {
      if (step !== "complete") {
        trafficBaselineRef.current = null;
        setCreditedTraffic(null);
      }
      return;
    }
    const current = members.find((member) => member.memberId === selectedMemberId);
    if (
      !trafficBaselineRef.current ||
      trafficBaselineRef.current.memberId !== selectedMemberId ||
      trafficBaselineRef.current.bought !== amountQuote.bytes
    ) {
      trafficBaselineRef.current = {
        memberId: selectedMemberId,
        limit: current?.totalLimit ?? 0,
        bought: amountQuote.bytes,
      };
      setCreditedTraffic({
        allowance: current?.totalLimit ?? 0,
        available: current?.availableBytes ?? 0,
        confirmed: false,
        reveal: 0,
      });
    }
    const baseline = trafficBaselineRef.current;
    let cancelled = false;
    let timer = 0;
    const deadline = Date.now() + 90_000;

    const apply = (member: MemberTraffic, confirmed: boolean) => {
      setMembers((rows) =>
        rows.map((row) => (row.memberId === member.memberId ? member : row)),
      );
      setCreditedTraffic((previous) => ({
        allowance: member.totalLimit,
        available: member.availableBytes,
        confirmed,
        reveal: confirmed ? (previous?.reveal ?? 0) + 1 : 0,
      }));
    };

    const poll = async () => {
      try {
        const response = await fetch("/api/lookup", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ query: baseline.memberId, domainId }),
        });
        if (cancelled) return;
        if (response.ok) {
          const body = (await response.json()) as
            | { ok: true; members: MemberTraffic[] }
            | { ok?: false };
          if ("ok" in body && body.ok) {
            const member =
              body.members.find((row) => row.memberId === baseline.memberId) ??
              body.members[0];
            if (member) {
              const confirmed = member.totalLimit >= baseline.limit + baseline.bought;
              if (confirmed || Date.now() >= deadline) {
                apply(member, true);
                return;
              }
            }
          }
        }
      } catch {
        if (cancelled) return;
      }
      if (cancelled || Date.now() >= deadline) return;
      timer = window.setTimeout(() => {
        void poll();
      }, 2_000);
    };

    void poll();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // The baseline is the lookup already on screen. Later reads must not reset it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [amountQuote?.bytes, domainId, selectedMemberId, step]);
  const nowMs = nowLocalMs + serverOffsetMs;
  const clock = quote ? quoteClock(quote.validUntil, nowMs) : null;
  const roundContractId = quote?.round?.contractId ?? null;
  const submissionOpen = Boolean(
    clock && !roundBlocked && quoteAllowsSubmission(clock, roundContractId),
  );
  const quoteStatus = clock ? quoteStatusMessage(clock.state) : "";

  const handleQuoteStale = useCallback(() => {
    confirmAfterAssert.current = false;
    setPriceAssertion(null);
    setRoundBlocked(true);
  }, []);

  const selectedMember =
    members.find((member) => member.memberId === selectedMemberId) ?? null;

  const purchase = useTrafficPurchase({
    domainId,
    memberId: selectedMemberId,
    rates: quote?.rates ?? null,
    bytes: requestedBytes != null ? String(requestedBytes) : "",
    baselineTotalLimit: selectedMember?.totalLimit ?? null,
    roundContractId,
    onQuoteStale: handleQuoteStale,
  });
  const quoteRef = useRef(quote);
  const requestedBytesRef = useRef(requestedBytes);
  const modeRef = useRef(mode);
  useEffect(() => {
    quoteRef.current = quote;
    requestedBytesRef.current = requestedBytes;
    modeRef.current = mode;
  }, [mode, quote, requestedBytes]);

  const commitQuote = useCallback((body: QuoteResponse) => {
    const previous = quoteRef.current;
    const bytes = requestedBytesRef.current;
    const serverNow = Date.parse(body.quotedAt);
    if (Number.isFinite(serverNow)) setServerOffsetMs(serverNow - Date.now());
    const freshClock = quoteClock(body.validUntil, Number.isFinite(serverNow) ? serverNow : Date.now());
    const contractId = body.round?.contractId ?? null;
    const submittable = quoteAllowsSubmission(freshClock, contractId);
    let ccChanged = false;
    if (bytes != null && bytes > 0) {
      const next = quoteFromBytes(bytes, body.rates);
      if (previous) {
        ccChanged = Math.abs(quoteFromBytes(bytes, previous.rates).cc - next.cc) > 1e-8;
      }
      const ratesChanged =
        !previous ||
        previous.rates.amuletPriceUsd !== body.rates.amuletPriceUsd ||
        previous.rates.extraTrafficPriceUsdPerMb !== body.rates.extraTrafficPriceUsdPerMb;
      if (ratesChanged && modeRef.current === "usd") {
        setRawAmount(formatGroupedAmount(next.usd.toFixed(2)));
      } else if (ratesChanged && modeRef.current === "cc") {
        setRawAmount(formatGroupedAmount(next.cc.toFixed(2)));
      }
      if (ccChanged) {
        setPriceRefresh((current) => current + 1);
        setPriceAssertion(null);
        confirmAfterAssert.current = false;
      }
    }
    if (submittable) setPriceError(null);
    if (
      submittable &&
      (ccChanged ||
        (contractId &&
          contractId !== (previous?.round?.contractId ?? null)))
    ) {
      setRoundBlocked(false);
      // A finished receipt keeps its transaction link. A new round only
      // clears a purchase that has not been confirmed yet.
      if (stepRef.current !== "complete") purchase.clearOutcome();
    }
    setQuote(body);
    setQuoteRefreshError(null);
    return { ccChanged, submittable };
  }, [purchase]);
  const commitQuoteRef = useRef(commitQuote);
  useEffect(() => {
    commitQuoteRef.current = commitQuote;
  }, [commitQuote]);
  const receiptPartyRef = useRef<string | null>(null);
  const connectedPartyId = walletPrimaryAccount?.partyId ?? "";
  const clearPurchaseOutcome = purchase.clearOutcome;

  useEffect(() => {
    if (step !== "complete") {
      receiptPartyRef.current = null;
      return;
    }
    if (!connectedPartyId) return;
    if (walletSwitchLeavesReceipt(receiptPartyRef.current, connectedPartyId)) {
      receiptPartyRef.current = null;
      clearPurchaseOutcome();
      setAgreed(false);
      setJurisdictionConfirmed(false);
      setStep("review");
      return;
    }
    receiptPartyRef.current = connectedPartyId;
  }, [clearPurchaseOutcome, connectedPartyId, step]);

  const handleRetryQuote = async () => {
    setQuoteError(null);
    setQuoteRefreshError(null);
    try {
      commitQuote(await requestQuote(walletPrimaryAccount?.partyId));
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "The network quote is unavailable.";
      if (quote) setQuoteRefreshError(message);
      else setQuoteError(message);
    }
  };

  useEffect(() => {
    if (purchase.busy || purchase.outcomeUnknown) {
      setStep("processing");
      return;
    }
    if (step !== "processing") return;
    if (purchase.submitError === QUOTE_ROUND_CHANGED) {
      setStep("review");
      return;
    }
    if (purchase.submitError) setStep("rejected");
    else if (purchase.phase?.startsWith("Submitted")) setStep("complete");
  }, [purchase.busy, purchase.outcomeUnknown, purchase.phase, purchase.submitError, step]);

  const quoteIdentity = quote ? quoteIdentityOf(quote) : "";
  const quoteState = clock?.state ?? null;
  useEffect(() => {
    if (!quoteIdentity || !quoteState) return;
    const shouldPoll =
      roundBlocked || quoteState === "blocked" || quoteState === "expired" || quoteState === "invalid";
    if (!shouldPoll) return;
    let cancelled = false;
    let timer = 0;
    const poll = async () => {
      try {
        const fresh = await requestQuote(walletPrimaryAccount?.partyId);
        if (cancelled) return;
        const current = quoteRef.current;
        if (!current || quoteIdentityOf(fresh) !== quoteIdentityOf(current)) {
          commitQuoteRef.current(fresh);
        }
        setQuoteRefreshError(null);
      } catch (error) {
        if (!cancelled) {
          const message = error instanceof Error ? error.message : "The network quote is unavailable.";
          setQuoteRefreshError(message === "fetch failed" ? "The network quote is unavailable." : message);
        }
      }
      if (!cancelled) {
        timer = window.setTimeout(() => {
          void poll();
        }, 2000);
      }
    };
    timer = window.setTimeout(() => {
      void poll();
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    quoteIdentity,
    quoteState,
    roundBlocked,
    walletPrimaryAccount?.partyId,
  ]);

  const connected = purchase.connection?.isConnected === true;
  const partyId = purchase.primaryAccount?.partyId ?? "";
  const selected = members.find((member) => member.memberId === selectedMemberId) ?? null;
  const networks = quote?.domainIds.length ? quote.domainIds : domainId ? [domainId] : [];
  const railStep = railStepFor(step);
  useEffect(() => {
    const index = RAIL.indexOf(railStep);
    setFurthestRailIndex((current) => Math.max(current, index));
  }, [railStep]);
  const shortfall =
    purchase.insufficientBalance &&
    purchase.requiredCc !== null &&
    purchase.totalCc !== null
      ? purchase.requiredCc - purchase.totalCc
      : 0;

  function onNetworkChange(next: string) {
    if (next === domainId) {
      return;
    }
    setDomainId(next);
    setMembers([]);
    setSelectedMemberId(null);
    setLookupError(null);
    setLookupMessage("");
    setAgreed(false);
    setJurisdictionConfirmed(false);
    setStep("target");
    setFurthestRailIndex(0);
    purchase.clearOutcome();
  }

  const networkDisconnected =
    connected && purchase.connection?.isNetworkConnected === false;
  const networkReason = purchase.connection?.networkReason ?? "network unavailable";

  const handleModeSwitch = (next: AmountMode) => {
    if (!quote || requestedBytes == null) {
      setMode(next);
      return;
    }
    const nextQuote = quoteFromBytes(requestedBytes, quote.rates);
    if (next === "bytes") setRawAmount(formatGroupedAmount(String(requestedBytes)));
    if (next === "usd") setRawAmount(formatGroupedAmount(nextQuote.usd.toFixed(2)));
    if (next === "cc") setRawAmount(formatGroupedAmount(nextQuote.cc.toFixed(2)));
    setMode(next);
    setAgreed(false);
    setJurisdictionConfirmed(false);
  };

  const handleAmountChange = (value: string) => {
    const formatted = formatGroupedAmount(value);
    setRawAmount(formatted);
    setAgreed(false);
    setJurisdictionConfirmed(false);
    setPriceError(null);
    setPriceAssertion(null);
    if (!quote) {
      setRequestedBytes(null);
      return;
    }
    const parsed = parseAmount(formatted);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setRequestedBytes(null);
      return;
    }
    const nextBytes = Math.round(quoteForMode(mode, parsed, quote.rates).bytes);
    setRequestedBytes(nextBytes > 0 ? nextBytes : null);
  };

  const quoteReady = Boolean(
    amountQuote && !amountQuote.belowMinimum && shortfall <= 0 && submissionOpen,
  );

  const canNavigateToRailStep = (item: RailStep) => {
    if (step === "processing" || purchase.busy) return false;
    if (step === "complete") return item === "complete";
    const index = RAIL.indexOf(item);
    if (index > furthestRailIndex || item === "complete") return false;
    if (item === "quote") return Boolean(selected && quote);
    if (item === "review") {
      return Boolean(selected && quote && amountQuote && connected);
    }
    return true;
  };

  const navigateToRailStep = (item: RailStep) => {
    if (!canNavigateToRailStep(item)) return;
    if (step === "rejected") purchase.clearOutcome();
    setStep(item);
  };

  const handleRailKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    item: RailStep,
  ) => {
    const backwards = event.key === "ArrowLeft" || event.key === "ArrowUp";
    const forwards = event.key === "ArrowRight" || event.key === "ArrowDown";
    if (!backwards && !forwards && event.key !== "Home" && event.key !== "End") {
      return;
    }
    event.preventDefault();
    const enabled = RAIL.filter(canNavigateToRailStep);
    if (enabled.length === 0) return;
    const current = enabled.indexOf(item);
    const next =
      event.key === "Home"
        ? enabled[0]
        : event.key === "End"
          ? enabled[enabled.length - 1]
          : enabled[
              (current + (backwards ? -1 : 1) + enabled.length) %
                enabled.length
            ];
    if (!next) return;
    navigateToRailStep(next);
    document.getElementById(`purchase-tab-${next}`)?.focus();
  };

  const assertPurchasePrice = async (): Promise<boolean> => {
    const bytes = requestedBytesRef.current;
    if (bytes == null || bytes <= 0) return false;
    setCheckingPrice(true);
    setPriceError(null);
    try {
      const fresh = await requestQuote(walletPrimaryAccount?.partyId);
      const result = commitQuote(fresh);
      if (!result.submittable) {
        setPriceAssertion(null);
        const freshNow = Date.parse(fresh.quotedAt);
        const freshState = quoteClock(fresh.validUntil, Number.isFinite(freshNow) ? freshNow : Date.now()).state;
        setPriceError(
          freshState === "invalid" ? "Quote timing is unavailable." : "Waiting for the next CC price.",
        );
        return false;
      }
      if (result.ccChanged) return false;
      const next = quoteFromBytes(bytes, fresh.rates);
      if (next.belowMinimum || !coversMinimumPurchaseUsd(next.cc, fresh.rates)) {
        setPriceAssertion({ ok: false });
        setPriceError(`Minimum is ${formatUsd(minimumPurchaseUsd(fresh.rates))}.`);
        return false;
      }
      setPriceAssertion({ ok: true });
      return true;
    } catch (error) {
      setPriceAssertion(null);
      setPriceError(error instanceof Error ? error.message : "The network quote is unavailable.");
      return false;
    } finally {
      setCheckingPrice(false);
    }
  };

  useEffect(() => {
    if (step !== "review") return;
    let cancelled = false;
    setReviewChecked(false);
    void assertPurchasePrice().finally(() => {
      if (!cancelled) setReviewChecked(true);
    });
    return () => {
      cancelled = true;
    };
    // Re-check when the review page opens. Confirm runs the same check again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  useEffect(() => {
    if (!confirmAfterAssert.current || checkingPrice) return;
    if (!priceAssertion?.ok) {
      confirmAfterAssert.current = false;
      return;
    }
    confirmAfterAssert.current = false;
    void purchase.onPurchase();
  }, [checkingPrice, priceAssertion, purchase]);
  function refreshSavedValidators() {
    setSavedValidators(hasPreferencesConsent() ? readSavedValidators() : []);
  }

  useEffect(() => {
    const onConsentChange = () => {
      if (hasPreferencesConsent()) {
        setSavedValidators(readSavedValidators());
        setSaveError((current) => (current === ADDRESS_BOOK_CONSENT_REQUIRED ? null : current));
        return;
      }
      setSavedValidators([]);
    };
    window.addEventListener(COOKIE_CONSENT_EVENT, onConsentChange);
    return () => window.removeEventListener(COOKIE_CONSENT_EVENT, onConsentChange);
  }, []);

  function addressBookError(label: string, memberId: string) {
    return savedValidatorsWouldFit(readSavedValidators(), label, memberId)
      ? ADDRESS_BOOK_UNAVAILABLE
      : ADDRESS_BOOK_FULL;
  }

  function handleSaveSelected() {
    if (!selected) return;
    if (!preferencesAllowed) {
      setSaveError(ADDRESS_BOOK_CONSENT_REQUIRED);
      return;
    }
    if (!saveValidator(saveLabel, selected.memberId)) {
      setSaveError(addressBookError(saveLabel, selected.memberId));
      return;
    }
    setSaveError(null);
    refreshSavedValidators();
  }

  function handleRenameSaved(memberId: string, label: string) {
    if (!preferencesAllowed) return ADDRESS_BOOK_CONSENT_REQUIRED;
    if (!renameSavedValidator(memberId, label)) return addressBookError(label, memberId);
    refreshSavedValidators();
    return null;
  }

  function handleForgetSaved(memberId: string) {
    if (!forgetSavedValidator(memberId)) return ADDRESS_BOOK_UNAVAILABLE;
    refreshSavedValidators();
    return null;
  }

  function useSavedValidator(memberId: string) {
    setStep("target");
    setLookupQuery(memberId);
    void onLookup(memberId);
  }

  const assemblyMode: AssemblyMode = purchase.phase?.startsWith("Submitted")
    ? "done"
    : purchase.phase?.toLowerCase().includes("wallet")
      ? "wallet"
      : purchase.phase?.toLowerCase().includes("confirm") ||
          purchase.phase?.toLowerCase().includes("network") ||
          purchase.phase?.toLowerCase().includes("ledger")
        ? "network"
        : "submit";

  return (
    <>
      <p className="sr-only" aria-live="polite">
        {[purchase.phase, lookupMessage, quoteStatus].filter(Boolean).join(". ")}
      </p>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:top-[calc(var(--banner-h,0px)+1rem)] focus:left-4 focus:z-50 focus:rounded-full focus:bg-accent focus:px-4 focus:py-3 focus:font-semibold focus:text-accent-ink">
        Skip to content
      </a>
      <header className="sticky top-[calc(var(--banner-h,0px)+1rem)] z-30 mx-auto flex w-full max-w-2xl items-center justify-between gap-3 rounded-full border border-white/[0.1] bg-surface/85 py-2.5 pr-2.5 pl-5 bar-shadow backdrop-blur-md">
        <a
          href={homeHref}
          aria-label="Back to home"
          className="group inline-flex h-12 shrink-0 items-center gap-2 rounded-full font-semibold tracking-tight text-ink no-underline transition-colors duration-150 hover:text-accent-light focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-light"
        >
          <span aria-hidden="true" className="transition-transform duration-150 group-hover:-translate-x-0.5">←</span>
          <span>Home</span>
        </a>
        <div className="flex min-w-0 items-center gap-2.5">
          {connected && purchase.totalCc !== null ? (
            <p className="shrink-0 font-mono text-sm font-semibold tracking-tight text-ink tabular-nums">{formatCc(purchase.totalCc)}</p>
          ) : null}
          <button
            type="button"
            className={`inline-flex h-12 min-w-0 max-w-full shrink cursor-pointer items-center gap-2 overflow-hidden rounded-full px-4 text-sm font-semibold tracking-tight transition-all duration-150 active:scale-[0.98] ${
              connected
                ? "border border-white/12 bg-surface-elevated text-ink hover:border-accent/55 hover:bg-[#1e293b]"
                : "bg-accent text-accent-ink btn-primary-shadow hover:bg-accent-strong"
            }`}
            aria-label={
              connected && partyId
                ? `Switch wallet. Connected as ${partyId}`
                : "Connect wallet"
            }
            title={
              connected && partyId
                ? `Switch wallet — ${partyId}`
                : undefined
            }
            onClick={() => setWalletOpen(true)}
          >
            {connected && partyId ? (
              <>
                <span className="status-breathe size-2 shrink-0 rounded-full bg-success shadow-[0_0_8px_rgb(52_211_153/0.7)]" aria-hidden="true" />
                <span className="grid min-w-0 text-left leading-tight">
                  <span>Switch wallet</span>
                  <span className="truncate font-mono text-[0.68rem] font-medium text-ink-muted">
                    {shortParty(partyId)}
                  </span>
                </span>
              </>
            ) : (
              <span className="truncate">Connect wallet</span>
            )}
          </button>
        </div>
      </header>

      <main
        id="main"
        className={`relative mx-auto mt-6 w-full max-w-2xl ${step === "target" ? "mb-5" : "mb-10"}`}
      >
        <ol
          className="mb-4 flex items-center justify-between gap-2 px-1 min-[1100px]:absolute min-[1100px]:top-2 min-[1100px]:right-[calc(100%+1.5rem)] min-[1100px]:mb-0 min-[1100px]:w-max min-[1100px]:flex-col min-[1100px]:items-start min-[1100px]:px-0"
          aria-label="Purchase progress"
          role="tablist"
        >
          {RAIL.map((item) => {
            const current = RAIL.indexOf(railStep);
            const index = RAIL.indexOf(item);
            const state = index < current ? "done" : index === current ? "current" : "upcoming";
            const enabled = canNavigateToRailStep(item);
            return (
              <li
                key={item}
                role="presentation"
                className="shrink-0"
              >
                <button
                  type="button"
                  role="tab"
                  id={`purchase-tab-${item}`}
                  aria-controls="purchase-step-panel"
                  aria-label={`Go to ${RAIL_LABEL[item]} step`}
                  aria-selected={state === "current"}
                  disabled={!enabled}
                  tabIndex={state === "current" ? 0 : -1}
                  className={`flex h-12 items-center gap-2.5 rounded-full text-sm font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-light disabled:cursor-default ${state === "done" ? "text-ink" : state === "current" ? "text-primary" : "text-ink-muted"} ${enabled && state !== "current" ? "cursor-pointer hover:text-primary" : ""}`}
                  onClick={() => navigateToRailStep(item)}
                  onKeyDown={(event) => handleRailKeyDown(event, item)}
                >
                  <span
                    className={`inline-flex size-[1.15rem] items-center justify-center rounded-full transition-all duration-200 ${
                      state === "done"
                        ? "border border-success/50 bg-success-soft text-success"
                        : state === "current"
                          ? "bg-accent rail-dot-active"
                          : "border border-white/10 bg-surface-elevated"
                    }`}
                  >
                    {state === "done" ? (
                      <svg className="size-2.5" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                        <path d="M2.5 6.2 4.8 8.5 9.5 3.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    ) : state === "current" ? (
                      <span className="size-1.5 rounded-full bg-white" />
                    ) : null}
                  </span>
                  {RAIL_LABEL[item]}
                </button>
              </li>
            );
          })}
        </ol>

        <div
          ref={windowRef}
          id="purchase-step-panel"
          role="tabpanel"
          aria-labelledby={`purchase-tab-${railStep}`}
          className={`rounded-xl border border-white/[0.09] bg-surface panel-shadow ${step === "target" ? "p-5" : "p-6"} ${walletOpen ? "[&_.text-danger]:invisible" : ""}`}
        >
          {step !== "target" && !quote && !quoteError ? (
            <p className="text-sm text-ink-muted">Reading the network quote…</p>
          ) : null}
          {step === "target" ? (
            <form
              key="step-target"
              className="step-fade grid gap-4"
              onSubmit={(event) => {
                event.preventDefault();
                void onLookup();
              }}
            >
              <h2 className="text-[clamp(1.8rem,3vw,2.3rem)] leading-tight font-bold tracking-tight text-primary">
                Validator
              </h2>
              <p className="text-sm text-ink-muted">
                Choose the validator that receives traffic. Your connected wallet signs and submits from
                its own participant, which is usually a different validator.
              </p>
              {networks.length > 1 ? (
                <div className="grid gap-2">
                  <p className="text-sm font-semibold">Network</p>
                  <NetworkMenu value={domainId} options={networks} onChange={onNetworkChange} />
                </div>
              ) : null}
              <div className="grid gap-1.5">
                <label className="text-sm font-semibold text-ink" htmlFor="validator-query">
                  Search for validator
                </label>
                <div className="flex gap-2">
                  <input
                    id="validator-query"
                    className="h-12 min-w-0 flex-1 rounded-md border border-white/12 bg-surface-sunken px-4 font-mono text-ink placeholder:text-disabled-ink transition-all duration-150 focus:border-accent-light focus:shadow-[0_0_0_3px_rgb(59_130_246/0.18)] focus:outline-none"
                    value={lookupQuery}
                    placeholder="PAR::"
                    autoComplete="off"
                    spellCheck={false}
                    onChange={(event) => setLookupQuery(event.target.value)}
                  />
                  <button
                    className={`${secondaryButton} w-28 shrink-0`}
                    type="submit"
                    disabled={lookingUp || !domainId}
                  >
                    {lookingUp ? "Finding…" : "Find"}
                  </button>
                </div>
                <p className="text-sm text-ink-muted">
                  {quote?.fixture
                    ? "Local preview. Paste any participant id. The deployed app calls Scan."
                    : proxy
                      ? "This scan proxy does not publish participant lookup. Paste a participant or party id when a Scan that exposes those reads is available."
                      : "Paste a participant id (PAR::…) or a party id."}
                </p>
                <RetryableError
                  error={quoteError}
                  label="Retry quote"
                  onRetry={() => void handleRetryQuote()}
                />
                {!quote && !quoteError ? <p className="text-sm text-ink-muted">Reading the network quote…</p> : null}
                {lookupError ? <p className="text-sm text-danger">{uiErrorName(lookupError)}</p> : null}
                {lookupMessage ? <p className="text-sm text-ink-muted">{lookupMessage}</p> : null}
              </div>
              <div
                className={`grid gap-2 transition-opacity duration-300 ${lookingUp ? "pointer-events-none opacity-60" : ""}`}
                role="radiogroup"
                aria-label="Matching validators"
                aria-busy={lookingUp}
              >
                {members.map((member) => {
                  const checked = member.memberId === selectedMemberId;
                  const savedEntry = savedValidators.find(
                    (entry) => entry.memberId === normalizeMemberId(member.memberId),
                  );
                  return (
                    <div
                      key={member.memberId}
                      className={`grid gap-2 rounded-lg border p-3 transition-all duration-150 ${checked ? "border-accent/55 bg-accent-soft" : "border-white/[0.08] bg-surface-sunken/80 hover:border-white/20"}`}
                    >
                      <label className="grid cursor-pointer grid-cols-[auto_1fr] gap-x-2.5">
                        <input
                          className="mt-1 size-[18px] accent-accent"
                          type="radio"
                          name="member"
                          value={member.memberId}
                          checked={checked}
                          disabled={lookingUp}
                          onChange={() => {
                            setSelectedMemberId(member.memberId);
                            setFurthestRailIndex(0);
                            setAgreed(false);
                            setJurisdictionConfirmed(false);
                          }}
                        />
                        <span className="font-mono text-sm font-medium break-all text-ink">{member.memberId}</span>
                      </label>
                      {checked ? (
                        <div className="grid gap-2 border-t border-white/[0.08] pt-3">
                          <div className="grid grid-cols-2 gap-3">
                            <div>
                              <p className="text-xs font-medium text-ink-muted">Allowance</p>
                              <p className="font-mono text-sm font-semibold tabular-nums text-primary">{formatBytes(member.totalLimit)}</p>
                            </div>
                            <div>
                              <p className="text-xs font-medium text-ink-muted">Available</p>
                              <p className="font-mono text-sm font-semibold tabular-nums text-primary">{formatBytes(member.availableBytes)}</p>
                            </div>
                          </div>
                          {member.availableBytes === 0 ? (
                            <p className="text-sm text-ink-muted">
                              No traffic is available on this validator. Continue to purchase more.
                            </p>
                          ) : null}
                          {savedEntry ? (
                            <p className="text-sm text-ink-muted">Saved as {savedEntry.label}</p>
                          ) : (
                            <div className="grid gap-2">
                              <label className="text-sm font-semibold text-ink" htmlFor="save-validator-name">
                                Save to address book
                              </label>
                              <div className="flex gap-2">
                                <input
                                  id="save-validator-name"
                                  className="h-12 min-w-0 flex-1 rounded-md border border-white/12 bg-surface-sunken px-4 text-ink placeholder:text-disabled-ink transition-all duration-150 focus:border-accent-light focus:shadow-[0_0_0_3px_rgb(59_130_246/0.18)] focus:outline-none"
                                  value={saveLabel}
                                  autoComplete="off"
                                  spellCheck={false}
                                  onChange={(event) => {
                                    setSaveLabel(event.target.value);
                                    setSaveError(null);
                                  }}
                                  onKeyDown={(event) => {
                                    if (event.key !== "Enter") return;
                                    event.preventDefault();
                                    handleSaveSelected();
                                  }}
                                />
                                <button
                                  type="button"
                                  className={`${secondaryButton} shrink-0`}
                                  onClick={handleSaveSelected}
                                >
                                  Save
                                </button>
                              </div>
                              {saveError ? (
                                <p className="text-sm text-ink-muted">
                                  {saveError}{" "}
                                  {saveError === ADDRESS_BOOK_CONSENT_REQUIRED ? (
                                    <button
                                      type="button"
                                      className="cursor-pointer font-semibold text-accent-light underline underline-offset-4 hover:text-ink"
                                      onClick={openCookieSettings}
                                    >
                                      Cookie settings
                                    </button>
                                  ) : null}
                                </p>
                              ) : null}
                            </div>
                          )}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
              <button
                className={primaryButton}
                type="button"
                disabled={lookingUp || !selected || !quote}
                onClick={() => setStep("quote")}
              >
                Continue
              </button>
            </form>
          ) : null}

          {step === "quote" && quote ? (
            <form
              key="step-quote"
              className="step-fade grid gap-6"
              onSubmit={(event) => {
                event.preventDefault();
                if (!connected) {
                  setWalletOpen(true);
                  return;
                }
                if (!quoteReady) return;
                void assertPurchasePrice().then((ok) => {
                  if (ok) setStep("review");
                });
              }}
            >
              <h2 className="text-[clamp(1.8rem,3vw,2.3rem)] leading-tight font-bold tracking-tight text-primary">
                Amount
              </h2>
              <div className="relative grid grid-cols-3 rounded-md border border-white/[0.09] bg-surface-sunken p-1" role="group" aria-label="How to enter the amount">
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute top-1 bottom-1 left-1 w-[calc((100%-0.5rem)/3)] rounded-sm bg-accent btn-primary-shadow transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    mode === "bytes"
                      ? "translate-x-0"
                      : mode === "usd"
                        ? "translate-x-full"
                        : "translate-x-[200%]"
                  }`}
                />
                {(
                  [
                    ["bytes", "Traffic"],
                    ["usd", "USD"],
                    ["cc", "CC"],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={mode === value}
                    className={`relative z-10 h-10 cursor-pointer rounded-sm text-sm font-semibold transition-colors duration-150 ${mode === value ? "text-accent-ink" : "text-ink-muted hover:text-ink"}`}
                    onClick={() => handleModeSwitch(value)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="grid gap-2">
                <div className="grid gap-2 rounded-md border border-white/12 bg-surface-sunken p-4 transition-all duration-150 focus-within:border-accent-light/80 focus-within:shadow-[0_0_0_3px_rgb(59_130_246/0.18)]">
                  <label className="text-sm font-semibold text-ink-muted" htmlFor="amount-input">
                    {mode === "bytes" ? "Traffic in bytes" : mode === "usd" ? "Budget in USD" : "Budget in CC"}
                  </label>
                  <input
                    id="amount-input"
                    className="w-full border-0 bg-transparent text-[clamp(2rem,5vw,2.8rem)] font-bold tracking-tight text-primary tabular-nums outline-none placeholder:text-disabled-ink"
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="0"
                    value={rawAmount}
                    onChange={(event) => handleAmountChange(event.target.value)}
                  />
                </div>
                {amountQuote?.belowMinimum ? (
                  <p className="text-sm text-danger">
                    Minimum is {formatBytes(purchaseMinBytes(quote.fees.minTopupBytes))}.
                  </p>
                ) : null}
                {priceError ? <p className="text-sm text-danger">{priceError}</p> : null}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-sm text-ink-muted">
                <span>
                  {formatUsd(quote.rates.extraTrafficPriceUsdPerMb)} per MB · {quote.rates.amuletPriceUsd.toFixed(4)} USD per CC
                </span>
                <PriceEstimateInfo
                  showEst={false}
                  note={CC_RATE_NOTE}
                  label="About the CC price"
                  align="start"
                />
                {!amountQuote && clock ? (
                  <QuoteCountdown state={clock.state} remainingMs={clock.remainingMs} />
                ) : null}
              </div>
              <QuoteStatusNotice status={quoteStatus} warning={clock?.state === "warning"} />
              <RetryableError
                error={quoteRefreshError}
                label="Retry quote"
                onRetry={() => void handleRetryQuote()}
              />
              <RetryableError
                error={purchase.balanceError}
                label="Retry balance"
                disabled={purchase.balanceLoading}
                onRetry={() => void purchase.refreshBalance()}
              />
              {amountQuote ? (
                <div className="grid gap-2">
                  {mode === "bytes" ? (
                    <>
                      <p className="text-sm text-ink-muted">You pay</p>
                      <p className="flex flex-wrap items-baseline gap-2 text-[1.8rem] font-bold tracking-tight text-primary">
                        <AnimatedCc value={payCc} refreshKey={priceRefresh} />
                        {clock ? <QuoteCountdown state={clock.state} remainingMs={clock.remainingMs} /> : null}
                        <PriceEstimateInfo align="start" />
                      </p>
                      <p className="flex flex-wrap items-baseline gap-2 text-[1.8rem] font-bold tracking-tight text-primary">
                        <span>{formatUsd(payUsd)}</span>
                        <EstimateTag />
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="text-sm text-ink-muted">Traffic you receive</p>
                      <p className="flex flex-wrap items-baseline gap-2 text-[1.8rem] font-bold tracking-tight text-primary">
                        <span>{formatTrafficMb(amountQuote.bytes)}</span>
                        <PriceEstimateInfo align="start" />
                      </p>
                      <p className="flex flex-wrap items-baseline gap-1.5 text-sm text-ink-muted">
                        <AnimatedCc value={payCc} refreshKey={priceRefresh} />
                        {clock ? <QuoteCountdown state={clock.state} remainingMs={clock.remainingMs} /> : null}
                        <span>· {formatUsd(payUsd)}</span>
                        <EstimateTag />
                      </p>
                    </>
                  )}
                </div>
              ) : null}
              {shortfall > 0 ? (
                <p className="rounded-md border border-warning/35 bg-warning/10 p-4 text-sm font-bold text-warning">
                  Need {formatCc(shortfall)} more. Add CC in your wallet, then come back. This app does not take a card payment.
                </p>
              ) : null}
              <NetworkDisconnectedNotice
                show={networkDisconnected}
                reason={networkReason}
              />
              <div className="grid gap-3">
                <button
                  className={primaryButton}
                  type="submit"
                  disabled={checkingPrice || purchase.preparing || !submissionOpen || (connected && !quoteReady)}
                >
                  {!submissionOpen
                    ? "Waiting for CC price…"
                    : checkingPrice
                      ? "Checking price…"
                      : !connected && amountQuote && !amountQuote.belowMinimum
                        ? "Connect wallet"
                        : "Review"}
                </button>
                <button className={ghostButton} type="button" onClick={() => setStep("target")}>
                  Back
                </button>
              </div>
            </form>
          ) : null}

          {step === "review" && quote && amountQuote && selected ? (
            <form
              key="step-review"
              className="step-fade grid min-w-0 gap-6 wrap-anywhere [&>*]:min-w-0"
              onSubmit={(event) => {
                event.preventDefault();
                if (
                  !submissionOpen ||
                  !purchaseConfirmReady({
                    termsAccepted: agreed,
                    jurisdictionConfirmed,
                  }) ||
                  !purchase.canPurchase ||
                  purchase.busy ||
                  purchase.preparing
                ) {
                  return;
                }
                confirmAfterAssert.current = true;
                void assertPurchasePrice();
              }}
            >
              <h2 className="text-[clamp(1.8rem,3vw,2.3rem)] leading-tight font-bold tracking-tight text-primary">
                Review
              </h2>
              <section className="grid gap-4 rounded-md border border-white/[0.09] bg-surface-sunken p-4" aria-label="Transfer">
                <div className="grid grid-cols-2 gap-4">
                  <div className="grid min-w-0 gap-1">
                    <p className="text-sm text-ink-muted">You send</p>
                    <p className="flex flex-wrap items-baseline gap-x-1.5 text-[1.7rem] leading-none font-bold tracking-tight text-primary tabular-nums">
                      <AnimatedCc value={payCc} refreshKey={priceRefresh} />
                      {clock ? <QuoteCountdown state={clock.state} remainingMs={clock.remainingMs} /> : null}
                      <PriceEstimateInfo align="start" />
                    </p>
                    <p className="text-sm text-ink-muted tabular-nums">{formatUsd(payUsd)}</p>
                  </div>
                  <div className="grid min-w-0 gap-1 text-right">
                    <p className="text-sm text-ink-muted">Traffic</p>
                    <p className="flex flex-wrap items-baseline justify-end gap-x-1.5 text-[1.7rem] leading-none font-bold tracking-tight text-primary tabular-nums">
                      <span>{formatTrafficMb(amountQuote.bytes)}</span>
                      <EstimateTag />
                    </p>
                    <p className="text-sm text-ink-muted tabular-nums">{formatBytes(amountQuote.bytes)}</p>
                  </div>
                </div>
                <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 border-t border-white/[0.08] pt-4">
                  <div className="grid min-w-0 gap-0.5">
                    <p className="text-sm text-ink-muted">From wallet</p>
                    <p className="truncate font-mono text-sm font-semibold tracking-tight text-primary" title={partyId}>
                      {partyId ? shortParty(partyId) : "—"}
                    </p>
                  </div>
                  <span aria-hidden="true" className="inline-flex size-7 items-center justify-center rounded-full border border-white/10 bg-surface-elevated text-sm leading-none text-accent-light">→</span>
                  <div className="grid min-w-0 gap-0.5 text-right">
                    <p className="text-sm text-ink-muted">To validator</p>
                    <p className="truncate font-mono text-sm font-semibold tracking-tight text-primary" title={selected.memberId}>
                      {validatorName(selected.memberId)}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-t border-white/[0.08] pt-3 text-sm">
                  <span className="text-ink-muted">Network</span>
                  <span className="flex min-w-0 flex-wrap items-baseline justify-end gap-x-2">
                    <span className="font-semibold text-primary">
                      {appNetworkLabel(appNetwork)}
                    </span>
                    {domainId ? (
                      <span
                        className="max-w-[16rem] truncate font-mono text-xs text-ink-muted"
                        title={domainId}
                      >
                        {domainId}
                      </span>
                    ) : null}
                  </span>
                </div>
              </section>
              <p className="flex flex-wrap items-center gap-1.5 text-sm text-ink-muted">
                <span>{quote.rates.amuletPriceUsd.toFixed(4)} USD per CC</span>
                <PriceEstimateInfo
                  showEst={false}
                  note={CC_RATE_NOTE}
                  label="About the CC price"
                  align="start"
                />
              </p>
              <QuoteStatusNotice status={quoteStatus} warning={clock?.state === "warning"} />
              <RetryableError
                error={quoteRefreshError}
                label="Retry quote"
                onRetry={() => void handleRetryQuote()}
              />
              {priceError ? <p className="text-sm text-danger">{priceError}</p> : null}
              <p
                className={
                  appNetwork === "mainnet"
                    ? "rounded-md border border-warning/35 bg-warning/10 p-3.5 text-sm font-medium text-ink"
                    : "text-sm text-ink"
                }
              >
                {reviewFinalityNotice(appNetwork)}
              </p>
              <PathMenu value={purchase.pathMode} onChange={purchase.setPathMode} />
              {purchase.pathStatus && purchase.pathStatus.path !== "token-standard" ? (
                partyId ? (
                  <p className="text-sm text-ink-muted">
                    {purchase.pathLabel}. {purchase.pathStatus.detail}
                  </p>
                ) : (
                  <div className="grid gap-2">
                    <p className="text-sm text-ink-muted">Connect a wallet to use token transfer.</p>
                    <button
                      className={`${secondaryButton} w-fit`}
                      type="button"
                      onClick={() => setWalletOpen(true)}
                    >
                      Connect wallet
                    </button>
                  </div>
                )
              ) : null}
              <NetworkDisconnectedNotice
                show={networkDisconnected}
                reason={networkReason}
              />
              <RetryableError
                error={purchase.submitError}
                label="Retry purchase"
                disabled={purchase.preparing || purchase.busy}
                onRetry={() => {
                  confirmAfterAssert.current = true;
                  void assertPurchasePrice();
                }}
              />
              <RetryableError
                error={purchase.balanceError}
                label="Retry balance"
                disabled={purchase.balanceLoading}
                onRetry={() => void purchase.refreshBalance()}
              />
              <RetryableError
                error={purchase.contextError}
                label="Retry purchase context"
                onRetry={purchase.retryContext}
              />
              <RetryableError
                error={purchase.pathError}
                label="Retry purchase path"
                onRetry={purchase.retryPath}
              />
              <RetryableError
                error={partyId ? purchase.pathStatus?.transferFactoryProbeError : null}
                label="Retry transfer factory"
                onRetry={purchase.retryPath}
              />
              <label className="flex cursor-pointer items-start gap-2.5 text-sm text-ink">
                <input
                  className="mt-0.5 size-[18px] accent-accent"
                  type="checkbox"
                  checked={agreed}
                  onChange={(event) => setAgreed(event.target.checked)}
                />
                <span>
                  I agree to the{" "}
                  <Link
                    href="/terms"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-accent-light underline underline-offset-2 transition-colors hover:text-primary"
                  >
                    Terms
                  </Link>
                  .
                </span>
              </label>
              <label className="flex cursor-pointer items-start gap-2.5 text-sm text-ink">
                <input
                  className="mt-0.5 size-[18px] accent-accent"
                  type="checkbox"
                  checked={jurisdictionConfirmed}
                  onChange={(event) => setJurisdictionConfirmed(event.target.checked)}
                />
                <span>I may buy traffic in my jurisdiction.</span>
              </label>
              <div className="grid gap-3">
                <button
                  className={primaryButton}
                  type="submit"
                  disabled={
                    checkingPrice ||
                    purchase.preparing ||
                    !submissionOpen ||
                    !reviewChecked ||
                    Boolean(priceError) ||
                    priceAssertion?.ok === false ||
                    !purchaseConfirmReady({
                      termsAccepted: agreed,
                      jurisdictionConfirmed,
                    }) ||
                    !purchase.canPurchase ||
                    purchase.busy
                  }
                >
                  {!submissionOpen
                    ? "Waiting for CC price…"
                    : checkingPrice || purchase.preparing
                      ? "Checking price…"
                      : "Confirm in wallet"}
                </button>
                <button className={ghostButton} type="button" onClick={() => setStep("quote")}>
                  Back
                </button>
              </div>
            </form>
          ) : null}

          {step === "processing" ? (
            <div key="step-processing" className="step-fade grid gap-6">
              <h2 className="text-[clamp(1.8rem,3vw,2.3rem)] leading-tight font-bold tracking-tight text-primary">
                Processing
              </h2>
              <Assembly mode={assemblyMode} />
              <p className="flex items-center gap-2.5 text-lg font-semibold tracking-tight text-primary" aria-live="polite">
                <span className="status-breathe size-2 shrink-0 rounded-full bg-accent-light shadow-[0_0_8px_rgb(96_165_250/0.75)]" aria-hidden="true" />
                <span>{purchase.phase ?? "Waiting for wallet"}</span>
              </p>
              <OpenWalletLink url={purchase.approvalUrl} />
              {purchase.outcomeUnknown && purchase.pendingSubmission ? (
                <dl className="grid gap-3 rounded-md border border-white/[0.09] bg-surface-sunken p-4">
                  <ReviewRow
                    label="Wallet"
                    value={purchase.pendingSubmission.partyId}
                    href={
                      quote
                        ? lighthousePartyUrl(purchase.pendingSubmission.partyId, quote.scanBaseUrl)
                        : undefined
                    }
                    mono
                  />
                  {purchase.pendingSubmission.memberId ? (
                    <ReviewRow label="Validator" value={purchase.pendingSubmission.memberId} mono />
                  ) : null}
                  {purchase.pendingSubmission.requestedBytes ? (
                    <ReviewRow
                      label="Traffic"
                      value={formatBytes(purchase.pendingSubmission.requestedBytes)}
                    />
                  ) : null}
                  {!purchase.pendingSubmission.memberId && purchase.pendingSubmission.commandId ? (
                    <ReviewRow label="Command ID" value={purchase.pendingSubmission.commandId} mono />
                  ) : null}
                </dl>
              ) : null}
              {purchase.outcomeUnknown ? (
                <div className="grid gap-3">
                  <button
                    className={primaryButton}
                    type="button"
                    disabled={purchase.busy}
                    onClick={() => void purchase.recheckOutcome()}
                  >
                    Check status
                  </button>
                  <button
                    className={secondaryButton}
                    type="button"
                    onClick={() => {
                      purchase.startOverAfterUnknown();
                      setAgreed(false);
                      setJurisdictionConfirmed(false);
                      setFurthestRailIndex(0);
                      setStep("target");
                    }}
                  >
                    Start over
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}

          {step === "rejected" ? (
            <div key="step-rejected" className="step-fade grid gap-6">
              <h2 className="text-[clamp(1.8rem,3vw,2.3rem)] leading-tight font-bold tracking-tight text-primary">
                Not approved
              </h2>
              <p className="text-sm text-ink-muted">{purchase.submitError ? uiErrorName(purchase.submitError) : "The purchase was not confirmed."}</p>
              <div className="grid gap-3">
                <button
                  className={primaryButton}
                  type="button"
                  onClick={() => {
                    purchase.clearOutcome();
                    setStep("review");
                  }}
                >
                  Try again
                </button>
                <button
                  className={secondaryButton}
                  type="button"
                  onClick={() => setWalletOpen(true)}
                >
                  Switch wallet
                </button>
                <button
                  className={ghostButton}
                  type="button"
                  onClick={() => void purchase.disconnectWallet()}
                >
                  Disconnect
                </button>
              </div>
            </div>
          ) : null}

          {step === "complete" && amountQuote && selected ? (
            <div key="step-complete" className="step-fade grid gap-6">
              <h2 className="text-[clamp(1.8rem,3vw,2.3rem)] leading-tight font-bold tracking-tight text-primary">
                Traffic credited
              </h2>
              <Assembly mode="done" />
              <dl className="grid gap-3 rounded-md border border-white/[0.09] bg-surface-sunken p-4">
                <ReviewRow label="Validator" value={selected.memberId} mono />
                <ReviewRow label="Traffic" value={formatBytes(amountQuote.bytes)} />
                <ReviewRow label="CC removed" value={formatCc(payCc)} />
                <ReviewRow
                  label="Available"
                  value={
                    <AnimatedBytes
                      value={creditedTraffic?.available ?? selected.availableBytes}
                      confirmed={creditedTraffic?.confirmed ?? false}
                      reveal={creditedTraffic?.reveal ?? 0}
                    />
                  }
                />
                <ReviewRow
                  label="Allowance"
                  value={
                    <AnimatedBytes
                      value={creditedTraffic?.allowance ?? selected.totalLimit}
                      confirmed={creditedTraffic?.confirmed ?? false}
                      reveal={creditedTraffic?.reveal ?? 0}
                    />
                  }
                />
                <ReviewRow
                  label="Update ID"
                  value={
                    purchase.updateId && isCantonUpdateId(purchase.updateId) ? (
                      purchase.updateId
                    ) : purchase.updateIdLookupPending ? (
                      <span className="cc-pending inline-block">Finding the transaction…</span>
                    ) : partyId && quote ? (
                      "View wallet on Lighthouse"
                    ) : (
                      "Confirmed"
                    )
                  }
                  href={
                    purchase.updateId &&
                    quote &&
                    isCantonUpdateId(purchase.updateId)
                      ? lighthouseTransactionUrl(purchase.updateId, quote.scanBaseUrl)
                      : !purchase.updateIdLookupPending && partyId && quote
                        ? lighthousePartyUrl(partyId, quote.scanBaseUrl)
                        : undefined
                  }
                  mono={Boolean(purchase.updateId && isCantonUpdateId(purchase.updateId))}
                />
              </dl>
              <button
                className={primaryButton}
                type="button"
                onClick={() => {
                  purchase.clearOutcome();
                  setStep("target");
                  void onLookup(selected.memberId);
                }}
              >
                Buy again
              </button>
            </div>
          ) : null}
        </div>
        {step === "target" ? (
          <SavedValidatorList
            className="mt-4 min-[1280px]:absolute min-[1280px]:top-0 min-[1280px]:left-[calc(100%+1.5rem)] min-[1280px]:mt-0 min-[1280px]:w-64 min-[1440px]:w-72"
            saved={savedValidators}
            disabled={lookingUp}
            onUse={useSavedValidator}
            onRename={handleRenameSaved}
            onRemove={handleForgetSaved}
          />
        ) : null}
      </main>
      <div className="mx-auto w-full max-w-2xl">
        <SiteFooter contained />
      </div>
      <WalletDialog open={walletOpen} onClose={closeWallet} />
    </>
  );
}

function ReviewRow({
  label,
  value,
  href,
  mono = false,
  emphasis = false,
  estimate,
}: {
  label: string;
  value: ReactNode;
  href?: string;
  mono?: boolean;
  emphasis?: boolean;
  estimate?: "tag" | "info";
}) {
  return (
    <div className="grid grid-cols-[8.75rem_minmax(0,1fr)] gap-2">
      <dt className="text-ink-muted">{label}</dt>
      <dd
        className={`text-right font-bold ${mono ? "break-all font-mono font-medium" : estimate ? "flex flex-wrap items-baseline justify-end gap-x-1.5" : "break-all"} ${emphasis ? "text-lg" : ""}`}
      >
        {href ? (
          <a
            href={href}
            target="_blank"
            rel="noreferrer"
            className="text-accent-light underline underline-offset-2 transition-colors hover:text-primary"
            title="Open in Lighthouse"
          >
            {value}
          </a>
        ) : (
          <span>{value}</span>
        )}
        {estimate === "info" ? <PriceEstimateInfo align="end" /> : null}
        {estimate === "tag" ? <EstimateTag /> : null}
      </dd>
    </div>
  );
}

function RetryableError({
  error,
  label,
  disabled,
  onRetry,
}: {
  error: string | null | undefined;
  label: string;
  disabled?: boolean;
  onRetry: () => void;
}) {
  if (!error) return null;
  return (
    <div className="grid gap-2">
      <p className="text-sm text-danger">{uiErrorName(error)}</p>
      <button
        className={secondaryButton}
        type="button"
        disabled={disabled}
        onClick={onRetry}
      >
        {label}
      </button>
    </div>
  );
}

function QuoteStatusNotice({
  status,
  warning,
}: {
  status: string | null;
  warning: boolean;
}) {
  if (!status) return null;
  return (
    <p className={`text-sm ${warning ? "text-warning" : "text-danger"}`}>
      {status}
    </p>
  );
}

function NetworkDisconnectedNotice({
  show,
  reason,
}: {
  show: boolean;
  reason: string;
}) {
  if (!show) return null;
  return (
    <p className="text-sm text-danger">
      Wallet is not connected to a Canton network ({reason}).
    </p>
  );
}
