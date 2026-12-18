"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isCantonUpdateId, PopupBlockedError } from "@partylayer/core";
import {
  usePartyLayer,
  useTransactionFlow,
  type TransactionConfirmation,
} from "@partylayer/react";
import { createWalletLedgerReader } from "@partylayer/sdk";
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
  formatInsufficientAmuletBalance,
  selectInputAmuletCids,
} from "@/lib/purchase/amulet-ledger";
import {
  PURCHASE_CONFIRMATION_FALLBACK_DELAY_MS,
  purchaseConfirmationFromPrepare,
  waitForPurchaseConfirmation,
  type PurchaseConfirmationRequest,
} from "@/lib/purchase/wait-for-purchase-confirmation";
import { canReadLedgerAccount } from "@/lib/dapp/account-readiness";
import { messageForProviderError } from "@/lib/dapp/errors";
import { useDappContext } from "@/components/DappProvider";
import { useAmuletBalance } from "@/hooks/useAmuletBalance";
import { legacyBuyMemberTrafficInputMinCc } from "@/lib/purchase/legacy-input-buffer";

export const QUOTE_ROUND_CHANGED = "The CC price changed. Review the updated amount.";

type PathMode = "token-standard" | "legacy";

export type PendingPurchaseSummary = {
  id: string;
  partyId: string;
  commandId?: string;
  memberId?: string;
  requestedBytes?: number;
};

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

async function fetchPurchaseContextJson(domainId: string): Promise<PurchaseContext> {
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
  return body.context;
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

const DEVNET_CAIP2 = "canton:da-devnet";
const UNKNOWN_STATUS_MESSAGE =
  "Submission status is unknown. Check your wallet before retrying.";

export function useTrafficPurchase({
  domainId,
  memberId,
  rates,
  bytes,
  roundContractId,
  onQuoteStale,
  onPurchased,
}: Options) {
  const client = usePartyLayer();
  const {
    connection,
    primaryAccount,
    status,
    ledgerApi,
    previewCc,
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
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [phase, setPhase] = useState<string | null>(null);
  const [updateId, setUpdateId] = useState<string | null>(null);
  const [commandId, setCommandId] = useState<string | null>(null);
  const [approvalUrl, setApprovalUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [contextRefresh, setContextRefresh] = useState(0);
  const [pathRefresh, setPathRefresh] = useState(0);

  const pendingConfirmByCommandRef = useRef<Map<string, PurchaseConfirmationRequest>>(
    new Map(),
  );
  const [pendingMetaByCommand, setPendingMetaByCommand] = useState<
    Record<string, { memberId: string; requestedBytes: number; pathLabel: string }>
  >({});
  const handledConfirmedIdsRef = useRef<Set<string>>(new Set());

  const reader = useMemo(
    () => createWalletLedgerReader(client, { networkId: DEVNET_CAIP2 }),
    [client],
  );
  const sessionUserId = status?.session?.userId;

  const confirm = useCallback(
    async ({
      transaction,
      signal,
    }: {
      transaction: {
        walletId: string;
        partyId: string;
        networkId: string;
        commandId?: string;
        beginExclusive?: number;
        updateId?: string;
        receipt?: { commandId?: string; updateId?: string; submittedAt: number };
      };
      signal: AbortSignal;
    }): Promise<TransactionConfirmation> => {
      const receiptUpdateId =
        transaction.receipt?.updateId && isCantonUpdateId(transaction.receipt.updateId)
          ? transaction.receipt.updateId
          : null;

      // 1. Primary path: PartyLayer wallet ledger reader (/v2/updates/update-by-id + /v2/commands/completions).
      let updateByIdUnavailable = false;
      try {
        const confirmed = await reader.confirmTransaction({ transaction, signal });
        if (confirmed.status === "confirmed") {
          return confirmed;
        }
        if (confirmed.status === "failed") {
          return { status: "failed", reason: confirmed.reason };
        }
      } catch {
        if (signal.aborted) {
          return { status: "unknown", reason: UNKNOWN_STATUS_MESSAGE };
        }
        updateByIdUnavailable = true;
      }

      // 2. Fallback: explicit /v2/commands/completions lookup via reader.resolveCommand.
      if (transaction.commandId && !signal.aborted) {
        try {
          const resolved = await reader.resolveCommand({
            commandId: transaction.commandId,
            beginExclusive: transaction.beginExclusive ?? 0,
            userId: sessionUserId,
            signal,
          });
          if (resolved.status === "committed" && isCantonUpdateId(resolved.updateId)) {
            return { status: "confirmed", updateId: resolved.updateId };
          }
        } catch {
          // Continue to receipt / Loop Data fallback.
        }
      }

      // If the wallet returned a valid Canton update ID in its receipt and does
      // not expose /v2/updates/update-by-id, accept the wallet's real update ID.
      if (receiptUpdateId && updateByIdUnavailable) {
        return { status: "confirmed", updateId: receiptUpdateId };
      }

      // 3. Final fallback for Token Standard transfers: Loop Data (/api/purchase/confirmation).
      const confirmationRequest = transaction.commandId
        ? pendingConfirmByCommandRef.current.get(transaction.commandId) ?? null
        : null;
      if (confirmationRequest && !signal.aborted) {
        try {
          const found = await waitForPurchaseConfirmation(confirmationRequest, {
            signal,
            initialDelayMs: 0,
          });
          if (isCantonUpdateId(found)) {
            return { status: "confirmed", updateId: found };
          }
        } catch {
          // Aborted or unavailable — stay unknown.
        }
      }

      return { status: "unknown", reason: UNKNOWN_STATUS_MESSAGE };
    },
    [reader, sessionUserId],
  );

  const flow = useTransactionFlow({
    blockWhileUnknown: true,
    submitTimeoutMs: 60_000,
    confirmationTimeoutMs: 15_000,
    confirm,
  });

  const unresolvedRecord = useMemo(
    () => flow.transactions.find((record) => record.status === "unknown") ?? null,
    [flow.transactions],
  );

  const outcomeUnknown = previewCc === null && unresolvedRecord !== null;

  const pendingSubmission = useMemo<PendingPurchaseSummary | null>(() => {
    if (!unresolvedRecord) return null;
    const meta = unresolvedRecord.commandId
      ? pendingMetaByCommand[unresolvedRecord.commandId]
      : undefined;
    return {
      id: unresolvedRecord.id,
      partyId: unresolvedRecord.partyId,
      ...(unresolvedRecord.commandId ? { commandId: unresolvedRecord.commandId } : {}),
      ...(meta?.memberId ? { memberId: meta.memberId } : {}),
      ...(meta?.requestedBytes ? { requestedBytes: meta.requestedBytes } : {}),
    };
  }, [pendingMetaByCommand, unresolvedRecord]);

  // Reflect restored or externally refined transaction status.
  useEffect(() => {
    if (unresolvedRecord) {
      setCommandId(unresolvedRecord.commandId ?? null);
      setPhase((current) => current ?? UNKNOWN_STATUS_MESSAGE);
    }
  }, [unresolvedRecord]);

  useEffect(() => {
    const latest = flow.transaction;
    if (
      !latest ||
      latest.status !== "confirmed" ||
      !latest.updateId ||
      handledConfirmedIdsRef.current.has(latest.id)
    ) {
      return;
    }
    handledConfirmedIdsRef.current.add(latest.id);
    const meta = latest.commandId
      ? pendingMetaByCommand[latest.commandId]
      : undefined;
    setSubmitError(null);
    setUpdateId(latest.updateId);
    setCommandId(latest.commandId ?? null);
    setPhase(`Submitted${meta?.pathLabel ?? ""}.`);
    void refreshBalance();
    onPurchased?.();
  }, [flow.transaction, onPurchased, pendingMetaByCommand, refreshBalance]);

  useEffect(() => {
    let cancelled = false;
    setContext(null);
    async function load() {
      setContextError(null);
      try {
        const nextContext = await fetchPurchaseContextJson(domainId);
        if (!cancelled) {
          setContext(nextContext);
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
    !flow.hasUnresolved &&
    !outcomeUnknown;

  const clearOutcome = useCallback(() => {
    if (flow.hasUnresolved) return;
    setPhase(null);
    setUpdateId(null);
    setCommandId(null);
    setSubmitError(null);
    setApprovalUrl(null);
  }, [flow.hasUnresolved]);

  const recheckOutcome = useCallback(async () => {
    if (!unresolvedRecord) return;
    setBusy(true);
    setPhase("Checking the submitted transaction…");
    try {
      const reconciled = await flow.reconcile(unresolvedRecord.id);
      if (reconciled.status === "confirmed" && reconciled.updateId) {
        handledConfirmedIdsRef.current.add(reconciled.id);
        const meta = reconciled.commandId
          ? pendingMetaByCommand[reconciled.commandId]
          : undefined;
        setSubmitError(null);
        setUpdateId(reconciled.updateId);
        setCommandId(reconciled.commandId ?? null);
        setPhase(`Submitted${meta?.pathLabel ?? ""}.`);
        await refreshBalance();
        onPurchased?.();
        return;
      }
      if (reconciled.status === "failed" || reconciled.status === "rejected") {
        setSubmitError(
          reconciled.error
            ? messageForProviderError(reconciled.error)
            : "The purchase was not confirmed.",
        );
        setPhase(null);
        return;
      }
      setPhase(UNKNOWN_STATUS_MESSAGE);
    } catch (error) {
      setPhase(
        error instanceof Error && error.message
          ? error.message
          : UNKNOWN_STATUS_MESSAGE,
      );
    } finally {
      setBusy(false);
    }
  }, [flow, onPurchased, pendingMetaByCommand, refreshBalance, unresolvedRecord]);

  const acknowledgeUnknown = useCallback(() => {
    if (!unresolvedRecord) return;
    flow.acknowledgeUnknown(unresolvedRecord.id);
    setPhase(null);
    setSubmitError("Dismissed after confirming the earlier transaction did not commit.");
  }, [flow, unresolvedRecord]);

  const onPurchase = useCallback(async () => {
    if (!canPurchase || !context || !memberId || !priced || !primaryAccount || !rates) {
      return;
    }
    const requiredInputCc = requiredCc ?? priced.cc;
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
      const loadPurchaseContext = async (): Promise<PurchaseContext> => {
        const nextContext = await fetchPurchaseContextJson(domainId);
        if (domainId && nextContext.synchronizerId !== domainId) {
          throw new Error(
            `Purchase context is for synchronizer ${nextContext.synchronizerId}, not ${domainId}.`,
          );
        }
        return nextContext;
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
          ledgerApi,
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
        buildTrafficPurchasePrepareExecute(ledgerApi, {
          path,
          context: ctx,
          tokenStandard: ts,
          providerPartyId: primaryAccount.partyId,
          memberId,
          trafficAmountBytes: priced.bytes,
          ccAmount: chargedCc ?? priced.cc,
        });

      let beginExclusive = 0;
      try {
        beginExclusive = await reader.readLedgerEnd();
      } catch {
        beginExclusive = 0;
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

      const confirmationRequest =
        resolvedPath === "token-standard"
          ? purchaseConfirmationFromPrepare(
              primaryParams,
              new Date(Date.now() - 2_000).toISOString(),
            )
          : null;
      const pendingPathLabel =
        resolvedPath === "token-standard" ? " (Token Standard)" : " (legacy)";

      if (confirmationRequest) {
        pendingConfirmByCommandRef.current.set(commandIdForSubmit, confirmationRequest);
      }
      setPendingMetaByCommand((current) => ({
        ...current,
        [commandIdForSubmit]: {
          memberId,
          requestedBytes: priced.bytes,
          pathLabel: pendingPathLabel,
        },
      }));

      const submitPromise = flow.submitTransaction(
        { signedTx: primaryParams },
        { commandId: commandIdForSubmit, beginExclusive },
      );

      let fallbackConfirmedUpdateId: string | null = null;
      let result: Awaited<typeof submitPromise> | null = null;

      if (confirmationRequest) {
        const fallbackAbort = new AbortController();
        const fallbackPromise = waitForPurchaseConfirmation(confirmationRequest, {
          signal: fallbackAbort.signal,
          initialDelayMs: PURCHASE_CONFIRMATION_FALLBACK_DELAY_MS,
        }).then(
          (found) => ({ kind: "fallback" as const, updateId: found }),
          () => ({ kind: "fallback-aborted" as const }),
        );

        const raced = await Promise.race([
          submitPromise.then((record) => ({ kind: "submit" as const, record })),
          fallbackPromise,
        ]);

        if (raced.kind === "fallback") {
          fallbackConfirmedUpdateId = raced.updateId;
          // Keep the hanging wallet promise from producing unhandled rejections.
          void submitPromise.catch(() => undefined);
        } else if (raced.kind === "submit") {
          fallbackAbort.abort();
          result = raced.record;
        } else {
          result = await submitPromise;
        }
      } else {
        result = await submitPromise;
      }

      if (fallbackConfirmedUpdateId) {
        setUpdateId(fallbackConfirmedUpdateId);
        setCommandId(commandIdForSubmit);
        setPhase(`Submitted${pendingPathLabel}.`);
        await refreshBalance();
        onPurchased?.();
        return;
      }

      if (!result) {
        setSubmitError("The purchase was not confirmed.");
        setPhase(null);
        return;
      }

      if (result.status === "unknown") {
        setPhase("Reading the ledger update…");
        try {
          result = await flow.reconcile(result.id);
        } catch {
          // Stay unknown if reconciliation fails.
        }
      }

      if (result.status === "confirmed") {
        handledConfirmedIdsRef.current.add(result.id);
        const confirmedUpdateId =
          result.updateId && isCantonUpdateId(result.updateId)
            ? result.updateId
            : null;
        setUpdateId(confirmedUpdateId);
        setCommandId(result.commandId ?? commandIdForSubmit);
        setPhase(`Submitted${pendingPathLabel}.`);
        await refreshBalance();
        onPurchased?.();
        return;
      }

      if (result.status === "unknown") {
        setCommandId(result.commandId ?? commandIdForSubmit);
        setPhase(UNKNOWN_STATUS_MESSAGE);
        return;
      }

      // Definite wallet rejection or pre-submit failure: safe to retry.
      if (
        result.error instanceof PopupBlockedError &&
        typeof result.error.details?.url === "string"
      ) {
        setApprovalUrl(result.error.details.url);
      }
      setSubmitError(
        result.error
          ? messageForProviderError(result.error)
          : "The purchase was not confirmed.",
      );
      setPhase(null);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message === QUOTE_ROUND_CHANGED
            ? QUOTE_ROUND_CHANGED
            : messageForProviderError(error)
          : "Purchase failed";
      if (message === QUOTE_ROUND_CHANGED) onQuoteStale?.();
      setSubmitError(message);
      setPhase(null);
    } finally {
      setBusy(false);
      setPreparing(false);
    }
  }, [
    canPurchase,
    chargedCc,
    context,
    domainId,
    flow,
    ledgerApi,
    memberId,
    onPurchased,
    onQuoteStale,
    pathStatus,
    previewCc,
    priced,
    primaryAccount,
    rates,
    reader,
    refreshBalance,
    requiredCc,
    resolvedPath,
    roundContractId,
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
    approvalUrl,
    outcomeUnknown,
    pendingSubmission,
    recheckOutcome,
    acknowledgeUnknown,
    clearOutcome,
    totalCc,
    balanceLoading,
    balanceError,
    refreshBalance,
    disconnectWallet,
  };
}

export type { PathMode };
