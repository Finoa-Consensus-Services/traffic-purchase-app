"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isCantonUpdateId, PopupBlockedError } from "@partylayer/core";
import {
  usePartyLayer,
  useTransactionFlow,
  type TransactionConfirmation,
} from "@partylayer/react";
import { createWalletLedgerReader } from "@partylayer/sdk";
import { useAppNetwork } from "@/components/AppNetworkProvider";
import { appNetworkCaip2 } from "@/lib/app-network";
import { clientApiError, readJsonBody } from "@/lib/http-json";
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
import {
  CONFIRMATION_TIMEOUT_MS,
  UNKNOWN_STATUS_MESSAGE,
  confirmSubmittedPurchase,
} from "@/lib/purchase/confirm-submitted-purchase";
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
  const body = (await readJsonBody(response)) as
    | { ok: true; context: PurchaseContext }
    | { error?: string }
    | null;
  if (!response.ok || !body || !("ok" in body) || !body.ok) {
    throw new Error(clientApiError(response, body, "Purchase context unavailable"));
  }
  return body.context;
}

type Options = {
  domainId: string;
  memberId: string | null;
  rates: TrafficRates | null;
  bytes: string;
  /** Target validator's total traffic allowance before purchase, used as Scan confirmation fallback when a wallet returns a receipt without an update ID. */
  baselineTotalLimit?: number | null;
  /** Quote's open-round contract. Omit to skip the check. Null fails closed. */
  roundContractId?: string | null;
  onQuoteStale?: () => void;
  onPurchased?: () => void;
};

async function verifyScanTrafficIncrease(options: {
  domainId: string;
  memberId: string;
  baselineTotalLimit: number;
  purchasedBytes: number;
}): Promise<boolean> {
  try {
    const response = await fetch("/api/lookup", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        query: options.memberId,
        domainId: options.domainId,
      }),
      cache: "no-store",
    });
    if (!response.ok) return false;
    const body = (await readJsonBody(response)) as {
      ok?: boolean;
      members?: Array<{ memberId?: string; totalLimit?: number }>;
    } | null;
    if (!body) return false;
    if (!body.ok || !Array.isArray(body.members)) return false;
    const member =
      body.members.find((row) => row.memberId === options.memberId) ??
      body.members[0];
    return (
      typeof member?.totalLimit === "number" &&
      member.totalLimit >= options.baselineTotalLimit + options.purchasedBytes
    );
  } catch {
    return false;
  }
}

export function useTrafficPurchase({
  domainId,
  memberId,
  rates,
  bytes,
  baselineTotalLimit = null,
  roundContractId,
  onQuoteStale,
  onPurchased,
}: Options) {
  const client = usePartyLayer();
  const appNetwork = useAppNetwork();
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
  const [updateIdLookupPending, setUpdateIdLookupPending] = useState(false);
  const [contextRefresh, setContextRefresh] = useState(0);
  const [pathRefresh, setPathRefresh] = useState(0);

  const pendingConfirmByCommandRef = useRef<Map<string, PurchaseConfirmationRequest>>(
    new Map(),
  );
  const backgroundUpdateAbortRef = useRef<AbortController | null>(null);
  const [pendingMetaByCommand, setPendingMetaByCommand] = useState<
    Record<string, { memberId: string; requestedBytes: number; pathLabel: string }>
  >({});
  const handledConfirmedIdsRef = useRef<Set<string>>(new Set());

  const cancelBackgroundUpdateLookup = useCallback(() => {
    backgroundUpdateAbortRef.current?.abort();
    backgroundUpdateAbortRef.current = null;
    setUpdateIdLookupPending(false);
  }, []);

  useEffect(() => () => {
    backgroundUpdateAbortRef.current?.abort();
    backgroundUpdateAbortRef.current = null;
  }, []);

  const reader = useMemo(
    () => createWalletLedgerReader(client, { networkId: appNetworkCaip2(appNetwork) }),
    [appNetwork, client],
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
        receipt?: {
          commandId?: string;
          walletCommandId?: string;
          updateId?: string;
          submittedAt: number;
        };
      };
      signal: AbortSignal;
    }): Promise<TransactionConfirmation> => {
      const confirmationRequest =
        (transaction.commandId
          ? pendingConfirmByCommandRef.current.get(transaction.commandId)
          : undefined) ??
        (transaction.receipt?.commandId
          ? pendingConfirmByCommandRef.current.get(transaction.receipt.commandId)
          : undefined) ??
        null;

      setPhase("Confirming transaction on network…");
      return confirmSubmittedPurchase({
        transaction,
        signal,
        reader,
        sessionUserId,
        confirmationRequest,
      });
    },
    [reader, sessionUserId],
  );

  const flow = useTransactionFlow({
    blockWhileUnknown: true,
    submitTimeoutMs: 60_000,
    confirmationTimeoutMs: CONFIRMATION_TIMEOUT_MS,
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
        const body = (await readJsonBody(response)) as
          | PathStatusResponse
          | { error?: string }
          | null;
        if (!response.ok || !body || !("ok" in body) || !body.ok) {
          throw new Error(
            clientApiError(response, body, "Purchase path status unavailable"),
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
    cancelBackgroundUpdateLookup();
    setPhase(null);
    setUpdateId(null);
    setCommandId(null);
    setSubmitError(null);
    setApprovalUrl(null);
  }, [cancelBackgroundUpdateLookup, flow.hasUnresolved]);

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
    cancelBackgroundUpdateLookup();
    flow.acknowledgeUnknown(unresolvedRecord.id);
    setPhase(null);
    setSubmitError("Dismissed after confirming the earlier transaction did not commit.");
  }, [cancelBackgroundUpdateLookup, flow, unresolvedRecord]);

  const startOverAfterUnknown = useCallback(() => {
    cancelBackgroundUpdateLookup();
    if (unresolvedRecord) {
      flow.acknowledgeUnknown(unresolvedRecord.id);
    }
    setPhase(null);
    setUpdateId(null);
    setCommandId(null);
    setSubmitError(null);
    setApprovalUrl(null);
  }, [cancelBackgroundUpdateLookup, flow, unresolvedRecord]);

  const startBackgroundUpdateLookup = useCallback(
    (request: PurchaseConfirmationRequest) => {
      cancelBackgroundUpdateLookup();
      const controller = new AbortController();
      backgroundUpdateAbortRef.current = controller;
      setUpdateIdLookupPending(true);
      const timer = window.setTimeout(() => controller.abort(), 20_000);
      void waitForPurchaseConfirmation(request, {
        signal: controller.signal,
        initialDelayMs: 0,
        delayMs: 2_000,
      })
        .then((found) => {
          if (!controller.signal.aborted && isCantonUpdateId(found)) {
            setUpdateId(found);
          }
        })
        .catch(() => undefined)
        .finally(() => {
          window.clearTimeout(timer);
          if (backgroundUpdateAbortRef.current === controller) {
            backgroundUpdateAbortRef.current = null;
            setUpdateIdLookupPending(false);
          }
        });
    },
    [cancelBackgroundUpdateLookup],
  );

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
    cancelBackgroundUpdateLookup();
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
        const tcBody = (await readJsonBody(tcResponse)) as
          | {
              ok: true;
              receiverPartyId: string;
              transferFactory: TransferFactoryContext;
              choiceArguments: TransferFactoryChoiceArguments;
              ccAmount: number;
            }
          | { error?: string }
          | null;
        if (!tcResponse.ok || !tcBody || !("ok" in tcBody) || !tcBody.ok) {
          throw new Error(
            clientApiError(tcResponse, tcBody, "Transfer context failed"),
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

      const confirmationRequest = purchaseConfirmationFromPrepare(
        primaryParams,
        new Date(Date.now() - 2_000).toISOString(),
      );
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
          // If the hanging wallet promise later times out as unknown, clear it so it
          // does not pull the user off the already-confirmed receipt screen.
          void submitPromise
            .then((lateRecord) => {
              if (lateRecord.status === "unknown") {
                flow.acknowledgeUnknown(lateRecord.id);
              }
            })
            .catch(() => undefined);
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

      // If the wallet threw/timed out without returning a receipt, useTransactionFlow
      // skipped confirm(); run one reconciliation pass (ledger + Lighthouse).
      // When a receipt IS present, useTransactionFlow already ran confirm() for the
      // full confirmation budget.
      if (result.status === "unknown" && !result.receipt) {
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

      // If the wallet returned an accepted receipt without a Canton update ID and
      // Lighthouse still hasn't indexed it, verify on-ledger traffic credit via Scan
      // before falling back to unknown.
      if (
        result.status === "unknown" &&
        result.receipt &&
        baselineTotalLimit !== null &&
        effectiveBytes !== null
      ) {
        const creditedOnScan = await verifyScanTrafficIncrease({
          domainId,
          memberId,
          baselineTotalLimit,
          purchasedBytes: effectiveBytes,
        });
        if (creditedOnScan) {
          flow.acknowledgeUnknown(result.id);
          setUpdateId(null);
          setCommandId(result.commandId ?? commandIdForSubmit);
          setPhase(`Submitted${pendingPathLabel}.`);
          if (confirmationRequest) {
            startBackgroundUpdateLookup(confirmationRequest);
          }
          await refreshBalance();
          onPurchased?.();
          return;
        }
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
    baselineTotalLimit,
    cancelBackgroundUpdateLookup,
    canPurchase,
    chargedCc,
    context,
    domainId,
    effectiveBytes,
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
    startBackgroundUpdateLookup,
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
    updateIdLookupPending,
    commandId,
    approvalUrl,
    outcomeUnknown,
    pendingSubmission,
    recheckOutcome,
    acknowledgeUnknown,
    startOverAfterUnknown,
    clearOutcome,
    totalCc,
    balanceLoading,
    balanceError,
    refreshBalance,
    disconnectWallet,
  };
}

export type { PathMode };
