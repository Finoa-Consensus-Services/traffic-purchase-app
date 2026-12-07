"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  quoteFromBytes,
  tokenStandardCcFromBytes,
  trafficBytesFromCc,
  type TrafficRates,
} from "@/lib/pricing";
import type {
  PurchaseContext,
  TokenStandardPurchaseContext,
} from "@/lib/purchase/types";
import type { TransferFactoryChoiceArguments } from "@/lib/purchase/build-transfer-choice-args";
import type { TransferFactoryContext } from "@/lib/purchase/fetch-transfer-factory";
import type { PurchasePath } from "@/lib/purchase/paths";
import { buildTrafficPurchasePrepareExecute } from "@/lib/purchase/build-traffic-purchase";
import {
  isLedgerUpdateId,
  needsLedgerUpdateLookup,
  readLedgerEndOffset,
  resolveSubmittedUpdateId,
} from "@/lib/purchase/ledger-update-id";
import {
  formatInsufficientAmuletBalance,
  selectInputAmuletCids,
} from "@/lib/purchase/amulet-ledger";
import { subscribeWalletSignatureApproval } from "@/lib/dapp/signature-approval";
import {
  submitPrepareExecute,
  type SubmitProvider,
} from "@/lib/dapp/transactions";
import {
  purchaseConfirmationFromPrepare,
  PURCHASE_CONFIRMATION_FALLBACK_DELAY_MS,
  recoverLedgerUpdateId,
  waitForPurchaseConfirmation,
} from "@/lib/purchase/wait-for-purchase-confirmation";
import { canReadLedgerAccount } from "@/lib/dapp/account-readiness";
import {
  clearBrowserPendingSubmission,
  executeBeforeFromPrepare,
  pendingSubmissionExpired,
  readBrowserPendingSubmission,
  writeBrowserPendingSubmission,
  type PendingSubmission,
} from "@/lib/purchase/pending-submission";
import { useDappContext } from "@/components/DappProvider";
import { useAmuletBalance } from "@/hooks/useAmuletBalance";
import { legacyBuyMemberTrafficInputMinCc } from "@/lib/purchase/legacy-input-buffer";

export const QUOTE_ROUND_CHANGED = "The CC price changed. Review the updated amount.";

type PathMode = "token-standard" | "legacy";

type PathStatusResponse = {
  ok: true;
  path: PurchasePath;
  detail: string;
  receiverPartyId: string | null;
  transferFactoryAvailable: boolean;
  transferFactoryProbeError: string | null;
  transferFactoryPathUsed: string | null;
  tokenStandardAvailable: boolean;
};

function withSynchronizer(path: string, synchronizerId: string) {
  const id = synchronizerId.trim();
  if (!id) {
    return path;
  }
  const params = new URLSearchParams({ synchronizerId: id });
  return `${path}?${params.toString()}`;
}

type Options = {
  domainId: string;
  memberId: string | null;
  rates: TrafficRates | null;
  bytes: string;
  /** Quote's open-round contract. Omit to skip the check. Null fails closed. */
  roundContractId?: string | null;
  onQuoteStale?: () => void;
  onPurchased?: () => void;
};

export function useTrafficPurchase({
  domainId,
  memberId,
  rates,
  bytes,
  roundContractId,
  onQuoteStale,
  onPurchased,
}: Options) {
  const {
    connection,
    primaryAccount,
    status,
    ledgerApi,
    purchaseSession,
    previewCc,
    approvalUrl: walletApprovalUrl,
    clearApprovalUrl,
    disconnectWallet,
  } = useDappContext();
  const {
    totalCc,
    loading: balanceLoading,
    error: balanceError,
    refresh: refreshBalance,
  } = useAmuletBalance();
  const [context, setContext] = useState<PurchaseContext | null>(null);
  const [contextError, setContextError] = useState<string | null>(null);
  const [pathStatus, setPathStatus] = useState<PathStatusResponse | null>(null);
  const [pathError, setPathError] = useState<string | null>(null);
  const [pathMode, setPathMode] = useState<PathMode>("token-standard");
  const restoredPending = useState(() => readBrowserPendingSubmission())[0];
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [phase, setPhase] = useState<string | null>(
    restoredPending ? "Checking your earlier purchase…" : null,
  );
  const [updateId, setUpdateId] = useState<string | null>(null);
  const receiptLookupRef = useRef(0);
  const [commandId, setCommandId] = useState<string | null>(restoredPending?.commandId ?? null);
  const [approvalUrl, setApprovalUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [outcomeUnknown, setOutcomeUnknown] = useState(restoredPending !== null);
  const [pendingSubmission, setPendingSubmission] = useState<PendingSubmission | null>(
    restoredPending,
  );
  const [contextRefresh, setContextRefresh] = useState(0);
  const [pathRefresh, setPathRefresh] = useState(0);
  const reconciliationRef = useRef<{
    partyId: string;
    userId?: string;
    commandId: string;
    beginExclusive: number;
    pathLabel: string;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    setContext(null);
    async function load() {
      setContextError(null);
      try {
        const response = await fetch(withSynchronizer("/api/purchase-context", domainId));
        const body = (await response.json()) as
          | { ok: true; context: PurchaseContext }
          | { error?: string };
        if (!response.ok || !("ok" in body) || !body.ok) {
          throw new Error(
            "error" in body && body.error
              ? body.error
              : "Purchase context unavailable",
          );
        }
        if (!cancelled) {
          setContext(body.context);
        }
      } catch (error) {
        if (!cancelled) {
          setContext(null);
          setContextError(
            error instanceof Error ? error.message : "Purchase context failed",
          );
        }
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [contextRefresh, domainId]);

  useEffect(() => {
    const partyId = primaryAccount?.partyId;
    let cancelled = false;
    setPathStatus(null);
    async function loadPath() {
      setPathError(null);
      try {
        const headers: HeadersInit = {};
        if (partyId) {
          headers["x-probe-sender"] = partyId;
        }
        const response = await fetch(
          withSynchronizer("/api/purchase/path-status", domainId),
          { headers },
        );
        const body = (await response.json()) as
          | PathStatusResponse
          | { error?: string };
        if (!response.ok || !("ok" in body) || !body.ok) {
          throw new Error(
            "error" in body && body.error
              ? body.error
              : "Purchase path status unavailable",
          );
        }
        if (!cancelled) {
          setPathStatus(body);
        }
      } catch (error) {
        if (!cancelled) {
          setPathStatus(null);
          setPathError(
            error instanceof Error ? error.message : "Path detection failed",
          );
        }
      }
    }
    void loadPath();
    return () => {
      cancelled = true;
    };
  }, [domainId, pathRefresh, primaryAccount?.partyId]);

  const resolvedPath = pathMode;
  const retryContext = useCallback(
    () => setContextRefresh((current) => current + 1),
    [],
  );
  const retryPath = useCallback(
    () => setPathRefresh((current) => current + 1),
    [],
  );

  const trafficBytes = Number(bytes);
  const priced =
    rates && Number.isFinite(trafficBytes) && trafficBytes > 0
      ? quoteFromBytes(trafficBytes, rates)
      : null;
  const chargedCc =
    priced && rates
      ? resolvedPath === "token-standard"
        ? tokenStandardCcFromBytes(priced.bytes, rates)
        : priced.cc
      : null;

  const effectiveBytes =
    priced && rates && chargedCc != null && resolvedPath === "token-standard"
      ? trafficBytesFromCc(chargedCc, rates)
      : priced?.bytes ?? null;

  const legacyInputCc =
    priced && chargedCc != null && resolvedPath === "legacy"
      ? legacyBuyMemberTrafficInputMinCc(chargedCc)
      : chargedCc;

  const requiredCc = legacyInputCc;

  const insufficientBalance =
    priced &&
    totalCc !== null &&
    !balanceLoading &&
    requiredCc !== null &&
    requiredCc > totalCc;

  const canPurchase =
    connection?.isConnected === true &&
    connection.isNetworkConnected !== false &&
    canReadLedgerAccount(primaryAccount) &&
    Boolean(memberId) &&
    Boolean(context) &&
    Boolean(rates) &&
    Boolean(priced) &&
    !priced?.belowMinimum &&
    !insufficientBalance &&
    !balanceLoading &&
    totalCc !== null &&
    Boolean(domainId) &&
    (resolvedPath !== "token-standard" || Boolean(pathStatus?.receiverPartyId)) &&
    pendingSubmission === null &&
    !outcomeUnknown;

  const releasePending = useCallback((next: PendingSubmission | null) => {
    if (next) writeBrowserPendingSubmission(next);
    else clearBrowserPendingSubmission();
    setPendingSubmission(next);
    reconciliationRef.current = next
      ? {
          partyId: next.partyId,
          userId: next.userId,
          commandId: next.commandId,
          beginExclusive: next.beginExclusive,
          pathLabel: next.pathLabel,
        }
      : null;
  }, []);

  const finishPending = useCallback(
    (foundUpdateId: string, pending: PendingSubmission) => {
      releasePending(null);
      setOutcomeUnknown(false);
      setSubmitError(null);
      setUpdateId(foundUpdateId);
      setCommandId(pending.commandId);
      setPhase(`Submitted${pending.pathLabel}.`);
      void refreshBalance();
      onPurchased?.();
    },
    [onPurchased, refreshBalance, releasePending],
  );

  const clearOutcome = useCallback(() => {
    if (readBrowserPendingSubmission()) return;
    receiptLookupRef.current += 1;
    setPhase(null);
    setUpdateId(null);
    setCommandId(null);
    setSubmitError(null);
    setApprovalUrl(null);
    setOutcomeUnknown(false);
    reconciliationRef.current = null;
    clearApprovalUrl();
  }, [clearApprovalUrl]);

  const recheckOutcome = useCallback(async () => {
    const pending = readBrowserPendingSubmission();
    if (!pending) return;
    if (pendingSubmissionExpired(pending)) {
      releasePending(null);
      setOutcomeUnknown(false);
      setPhase(null);
      setSubmitError("The earlier purchase window expired. Review the amount before trying again.");
      return;
    }
    setBusy(true);
    setPhase("Checking the submitted transaction…");
    try {
      const found = await resolveSubmittedUpdateId(ledgerApi, {
        partyId: pending.partyId,
        userId: pending.userId,
        commandOrSubmissionIds: [pending.commandId],
        beginExclusive: pending.beginExclusive,
      });
      if (!found || !isLedgerUpdateId(found)) {
        setPhase("Submission status is still unknown. Check your wallet before retrying.");
        return;
      }
      finishPending(found, pending);
    } finally {
      setBusy(false);
    }
  }, [finishPending, ledgerApi, releasePending]);

  const onPurchase = useCallback(async () => {
    if (!canPurchase || !context || !memberId || !priced || !primaryAccount || !rates) {
      return;
    }
    const requiredInputCc =
      resolvedPath === "legacy"
        ? legacyBuyMemberTrafficInputMinCc(chargedCc ?? priced.cc)
        : (chargedCc ?? priced.cc);
    if (totalCc !== null && requiredInputCc > totalCc) {
      setSubmitError(formatInsufficientAmuletBalance(totalCc, requiredInputCc));
      return;
    }
    const matchesQuoteRound = (openRoundContractId: string) => {
      if (roundContractId === undefined) return;
      if (!roundContractId || openRoundContractId !== roundContractId) {
        throw new Error(QUOTE_ROUND_CHANGED);
      }
    };
    setPreparing(true);
    setSubmitError(null);
    setUpdateId(null);
    setCommandId(null);
    setApprovalUrl(null);
    setOutcomeUnknown(false);
    reconciliationRef.current = null;
    clearApprovalUrl();
    if (previewCc !== null) {
      setBusy(true);
      setPhase("Waiting for wallet approval…");
      await new Promise((resolve) => {
        window.setTimeout(resolve, 700);
      });
      setCommandId("local-preview");
      setPhase("Submitted (local preview).");
      setBusy(false);
      setPreparing(false);
      return;
    }
    setPhase("Fetching latest purchase context…");
    try {
      const ledger = async (params: Parameters<typeof ledgerApi>[0]) => {
        const result = await ledgerApi(params);
        return result as Record<string, unknown>;
      };
      const loadPurchaseContext = async (): Promise<PurchaseContext> => {
        const ctxResponse = await fetch(
          withSynchronizer("/api/purchase-context", domainId),
        );
        const ctxBody = (await ctxResponse.json()) as
          | { ok: true; context: PurchaseContext }
          | { error?: string };
        if (!ctxResponse.ok || !("ok" in ctxBody) || !ctxBody.ok) {
          throw new Error(
            "error" in ctxBody && ctxBody.error
              ? ctxBody.error
              : "Purchase context unavailable",
          );
        }
        if (domainId && ctxBody.context.synchronizerId !== domainId) {
          throw new Error(
            `Purchase context is for synchronizer ${ctxBody.context.synchronizerId}, not ${domainId}.`,
          );
        }
        return ctxBody.context;
      };

      const gatedContext = await loadPurchaseContext();
      matchesQuoteRound(gatedContext.openMiningRound.contractId);
      let purchaseContext = gatedContext;
      let tokenStandard: TokenStandardPurchaseContext | undefined;
      if (resolvedPath === "token-standard") {
        const receiverPartyId = pathStatus?.receiverPartyId;
        if (!receiverPartyId) {
          throw new Error("Traffic-purchase receiver is not configured on Scan.");
        }
        setPhase("Fetching Token Standard transfer context…");
        const inputHoldingCids = await selectInputAmuletCids(
          ledger,
          primaryAccount.partyId,
          chargedCc ?? priced.cc,
        );
        const tcResponse = await fetch("/api/purchase/transfer-context", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            senderPartyId: primaryAccount.partyId,
            receiverPartyId,
            memberId,
            synchronizerId: purchaseContext.synchronizerId,
            ccAmount: chargedCc ?? priced.cc,
            trafficAmountBytes: priced.bytes,
            inputHoldingCids,
          }),
        });
        const tcBody = (await tcResponse.json()) as
          | {
              ok: true;
              receiverPartyId: string;
              transferFactory: TransferFactoryContext;
              choiceArguments: TransferFactoryChoiceArguments;
              ccAmount: number;
            }
          | { error?: string };
        if (!tcResponse.ok || !("ok" in tcBody) || !tcBody.ok) {
          throw new Error(
            "error" in tcBody && tcBody.error
              ? tcBody.error
              : "Transfer context failed",
          );
        }
        if (tcBody.ccAmount !== (chargedCc ?? priced.cc)) {
          throw new Error(QUOTE_ROUND_CHANGED);
        }
        tokenStandard = {
          receiverPartyId: tcBody.receiverPartyId,
          transferFactory: tcBody.transferFactory,
          choiceArguments: tcBody.choiceArguments,
        };
      }

      const buildParams = async (
        path: PurchasePath,
        ctx: PurchaseContext,
        ts?: TokenStandardPurchaseContext,
      ) =>
        buildTrafficPurchasePrepareExecute(ledger, {
          path,
          context: ctx,
          tokenStandard: ts,
          providerPartyId: primaryAccount.partyId,
          memberId,
          trafficAmountBytes: priced.bytes,
          ccAmount: chargedCc ?? priced.cc,
        });

      let ledgerOffsetBeforeSubmit = 0;
      try {
        ledgerOffsetBeforeSubmit = await readLedgerEndOffset(ledgerApi);
      } catch {
        ledgerOffsetBeforeSubmit = 0;
      }

      purchaseContext = await loadPurchaseContext();
      matchesQuoteRound(purchaseContext.openMiningRound.contractId);
      setBusy(true);
      setPhase("Waiting for wallet approval…");
      const builtParams =
        resolvedPath === "legacy"
          ? await buildParams("legacy", purchaseContext)
          : await buildParams(resolvedPath, purchaseContext, tokenStandard);
      const commandIdForSubmit = builtParams.commandId ?? crypto.randomUUID();
      const primaryParams = { ...builtParams, commandId: commandIdForSubmit };

      const session = purchaseSession();
      const confirmationRequest =
        resolvedPath === "token-standard"
          ? purchaseConfirmationFromPrepare(
              primaryParams,
              new Date(Date.now() - 2_000).toISOString(),
            )
          : null;
      const pendingPathLabel =
        resolvedPath === "token-standard" ? " (Token Standard)" : " (legacy)";
      const pendingRecord: PendingSubmission = {
        commandId: commandIdForSubmit,
        partyId: primaryAccount.partyId,
        ...(status?.session?.userId ? { userId: status.session.userId } : {}),
        beginExclusive: ledgerOffsetBeforeSubmit,
        path: resolvedPath,
        pathLabel: pendingPathLabel,
        memberId,
        requestedBytes: priced.bytes,
        ccAmount: chargedCc ?? priced.cc,
        confirmation: confirmationRequest,
        executeBefore: executeBeforeFromPrepare(primaryParams),
        createdAt: new Date().toISOString(),
      };
      releasePending(pendingRecord);
      const submitOptions = {
        timeoutMs: 60_000,
        onApprovalUrl: (url: string) => setApprovalUrl(url),
        confirmExecuted: confirmationRequest
          ? (_commandId: string, signal: AbortSignal) =>
              waitForPurchaseConfirmation(confirmationRequest, {
                signal,
                initialDelayMs: PURCHASE_CONFIRMATION_FALLBACK_DELAY_MS,
              })
          : undefined,
        partyLayerSubmit: session?.partyLayerSubmit,
        prepareExecuteAndWait: session?.prepareExecuteAndWait,
        provider: (session?.provider as SubmitProvider | undefined) ?? null,
      };
      const stopSignatureWatch = subscribeWalletSignatureApproval(() => {
        setPhase("Waiting for the submitted transaction…");
      });
      const outcome = await submitPrepareExecute(primaryParams, status, submitOptions).finally(
        stopSignatureWatch,
      );

      const pathLabel =
        "usedPath" in outcome && outcome.usedPath === "legacy-fallback"
          ? " (legacy fallback)"
          : resolvedPath === "token-standard"
            ? " (Token Standard)"
            : " (legacy)";
      let succeeded = outcome.ok;
      let reportedUpdateId = outcome.ok ? (outcome.updateId ?? null) : null;
      if (!outcome.ok && outcome.safeToRetry) {
        releasePending(null);
      }
      if (!outcome.ok && !outcome.safeToRetry) {
        setPhase("Reading the ledger update…");
        const found = await resolveSubmittedUpdateId(ledgerApi, {
          partyId: primaryAccount.partyId,
          userId: status?.session?.userId,
          commandOrSubmissionIds: [outcome.commandId],
          beginExclusive: ledgerOffsetBeforeSubmit,
        });
        if (found && isLedgerUpdateId(found)) {
          succeeded = true;
          reportedUpdateId = found;
          releasePending(null);
        } else {
          const recorded = {
            ...pendingRecord,
            commandId: outcome.commandId,
            pathLabel,
          };
          setCommandId(outcome.commandId);
          setOutcomeUnknown(true);
          setPendingSubmission(recorded);
          writeBrowserPendingSubmission(recorded);
          reconciliationRef.current = {
            partyId: primaryAccount.partyId,
            userId: status?.session?.userId,
            commandId: outcome.commandId,
            beginExclusive: ledgerOffsetBeforeSubmit,
            pathLabel,
          };
          setPhase(
            "Submission status is unknown. Check your wallet before retrying.",
          );
          return;
        }
      }
      if (!succeeded) {
        setSubmitError(outcome.ok ? "The purchase was not confirmed." : outcome.message);
        setPhase(null);
        return;
      }
      let ledgerUpdateId = reportedUpdateId;
      if (needsLedgerUpdateLookup(reportedUpdateId)) {
        setPhase("Reading the ledger update…");
        ledgerUpdateId = await resolveSubmittedUpdateId(ledgerApi, {
          partyId: primaryAccount.partyId,
          userId: status?.session?.userId,
          commandOrSubmissionIds: [reportedUpdateId, outcome.commandId].filter(
            (id): id is string => typeof id === "string" && id.length > 0,
          ),
          beginExclusive: ledgerOffsetBeforeSubmit,
          reportedUpdateId,
        });
      }
      releasePending(null);
      const ledgerId =
        ledgerUpdateId && isLedgerUpdateId(ledgerUpdateId) ? ledgerUpdateId : null;
      setUpdateId(ledgerId);
      setCommandId(outcome.commandId);
      setPhase(`Submitted${pathLabel}.`);
      if (!ledgerId) {
        const generation = receiptLookupRef.current + 1;
        receiptLookupRef.current = generation;
        void recoverLedgerUpdateId({
          ledgerApi,
          partyId: primaryAccount.partyId,
          userId: status?.session?.userId,
          commandId: outcome.commandId,
          beginExclusive: ledgerOffsetBeforeSubmit,
          confirmation: confirmationRequest,
        }).then((found) => {
          if (receiptLookupRef.current !== generation || !found) return;
          setUpdateId(found);
        });
      }
      await refreshBalance();
      onPurchased?.();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Purchase failed";
      if (message === QUOTE_ROUND_CHANGED) onQuoteStale?.();
      setSubmitError(message);
      setPhase(null);
    } finally {
      setBusy(false);
      setPreparing(false);
    }
  }, [
    canPurchase,
    context,
    domainId,
    ledgerApi,
    memberId,
    chargedCc,
    clearApprovalUrl,
    onQuoteStale,
    roundContractId,
    onPurchased,
    pathMode,
    pathStatus?.receiverPartyId,
    previewCc,
    purchaseSession,
    priced,
    primaryAccount,
    rates,
    refreshBalance,
    releasePending,
    resolvedPath,
    status,
    totalCc,
  ]);

  const pathLabel =
    resolvedPath === "token-standard"
      ? "Token Standard transfer"
      : "Legacy BuyMemberTraffic";

  return {
    connection,
    primaryAccount,
    contextError,
    retryContext,
    pathStatus,
    pathError,
    retryPath,
    pathMode,
    setPathMode,
    resolvedPath,
    pathLabel,
    priced,
    effectiveBytes,
    requiredCc,
    insufficientBalance,
    canPurchase,
    onPurchase,
    busy,
    preparing,
    submitError,
    phase,
    updateId,
    commandId,
    approvalUrl: approvalUrl ?? walletApprovalUrl,
    outcomeUnknown,
    pendingSubmission,
    recheckOutcome,
    clearOutcome,
    totalCc,
    balanceLoading,
    balanceError,
    refreshBalance,
    disconnectWallet,
  };
}

export type { PathMode };
