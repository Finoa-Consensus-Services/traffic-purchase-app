"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useSmoothDisclosure } from "@/components/buy/useSmoothDisclosure";
import { useSmoothSize } from "@/components/buy/useSmoothSize";
import { SDK_VERSION } from "@canton-network/dapp-sdk";
import { useDappContext } from "@/components/DappProvider";
import { useAmuletBalance } from "@/hooks/useAmuletBalance";
import { LOCAL_PREVIEW_WALLET_ID, isWalletUrl, localPreviewWalletEnabled, safeApprovalUrl } from "@/lib/local-preview";

const PartyLayerModal = dynamic(
  () => import("@/components/buy/PartyLayerModal").then((mod) => mod.PartyLayerModal),
  { ssr: false },
);

const primaryButton =
  "inline-flex h-12 w-full cursor-pointer items-center justify-center rounded-full bg-accent px-5 text-sm font-semibold tracking-tight text-accent-ink btn-primary-shadow transition-colors duration-150 hover:bg-accent-strong disabled:cursor-not-allowed disabled:bg-disabled disabled:text-disabled-ink disabled:shadow-none";
const secondaryButton =
  "inline-flex h-12 w-full cursor-pointer items-center justify-center rounded-full border border-white/12 bg-surface-elevated px-5 text-sm font-semibold tracking-tight text-ink transition-colors duration-150 hover:border-white/25 hover:bg-[#1e293b] disabled:cursor-not-allowed disabled:border-line disabled:bg-disabled disabled:text-disabled-ink";
const ghostButton =
  "inline-flex h-12 w-full cursor-pointer items-center justify-center rounded-full px-5 text-sm font-semibold tracking-tight text-ink-muted transition-colors duration-150 hover:text-ink";

export function WalletDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const {
    ref: dialogRef,
    sync: syncDialogSize,
    cancel: cancelDialogSize,
  } = useSmoothSize<HTMLDialogElement>({ dialog: true });
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const disclosureBodyRef = useRef<HTMLDivElement>(null);
  const dialogMotion = useMemo(
    () => ({ sync: syncDialogSize, cancel: cancelDialogSize }),
    [syncDialogSize, cancelDialogSize],
  );
  const { expanded, toggle, reset, closePanel } = useSmoothDisclosure(
    dialogRef,
    detailsRef,
    disclosureBodyRef,
    dialogMotion,
    open,
  );
  const {
    ready,
    status,
    connection,
    primaryAccount,
    wallets,
    approvalUrl,
    error,
    busy,
    refreshWallets,
    connectWallet,
    disconnectWallet,
    reconnectPartyLayer,
    registerRemoteWallet,
    removeSavedWallet,
    partyLayerEnabled,
  } = useDappContext();
  const { totalCc, loading, error: balanceError, refresh } = useAmuletBalance();
  const [remoteLabel, setRemoteLabel] = useState("");
  const [remoteUrl, setRemoteUrl] = useState("");
  const [adding, setAdding] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [partyLayerOpen, setPartyLayerOpen] = useState(false);
  const ignoreNextDialogClose = useRef(false);
  const connected = connection?.isConnected === true;
  const showChooser = !connected || switching;
  const wasConnected = useRef(connected);

  useEffect(() => {
    const loggedIn = connected && !wasConnected.current;
    wasConnected.current = connected;
    if (open && loggedIn) {
      setSwitching(false);
      setPartyLayerOpen(false);
      onClose();
    }
    if (loggedIn) setPartyLayerOpen(false);
  }, [connected, open, onClose]);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (partyLayerOpen) return;
    if (open && !dialog.open) {
      dialog.showModal();
      syncDialogSize();
    } else if (!open && dialog.open) {
      cancelDialogSize();
      dialog.close();
      reset();
    } else if (!open) {
      cancelDialogSize();
      reset();
    }
  }, [dialogRef, open, partyLayerOpen, syncDialogSize, cancelDialogSize, reset]);

  useEffect(() => {
    if (!open) {
      setAdding(false);
      return;
    }
    void refreshWallets();
  }, [open, refreshWallets]);

  useEffect(() => {
    if (!showChooser) closePanel();
  }, [showChooser, closePanel]);

  const handleDialogClose = () => {
    if (ignoreNextDialogClose.current) {
      ignoreNextDialogClose.current = false;
      return;
    }
    onClose();
  };

  const handleOpenPartyLayer = () => {
    setSwitching(false);
    // Closing the native dialog would end the connect flow. The page stays in
    // that flow until PartyLayer itself closes, so Review does not show a
    // stale connection error behind the picker.
    ignoreNextDialogClose.current = true;
    cancelDialogSize();
    dialogRef.current?.close();
    reset();
    const openPicker = () => setPartyLayerOpen(true);
    if (connected || error) {
      void disconnectWallet().finally(openPicker);
      return;
    }
    openPicker();
  };

  const finishPartyLayerDialog = () => {
    setSwitching(false);
    setPartyLayerOpen(false);
    onClose();
  };

  const handleConnect = (providerId: string) => {
    void connectWallet(providerId).then((result) => {
      if (result.connected) {
        setSwitching(false);
        onClose();
      }
    });
  };

  const handleSwitchWallet = () => {
    setSwitching(true);
    void disconnectWallet();
  };

  const handleRemoveWallet = (providerId: string) => {
    void removeSavedWallet(providerId);
  };

  const handleReconnectLoop = () => {
    void reconnectPartyLayer("loop");
  };

  const handleAddWallet = () => {
    const url = remoteUrl.trim();
    if (!url) return;
    if (!isWalletUrl(url)) return;
    registerRemoteWallet(remoteLabel, url);
    setRemoteLabel("");
    setRemoteUrl("");
    setAdding(false);
  };

  const preview = localPreviewWalletEnabled();
  const showAddForm = wallets.length === 0 || adding;

  const title = showChooser ? "Connect wallet" : "Wallet";
  const legacyChooser = (
    <>
      {preview ? (
        <button
          type="button"
          className={secondaryButton}
          disabled={busy || !ready}
          onClick={() => handleConnect(LOCAL_PREVIEW_WALLET_ID)}
        >
          <span className="grid min-w-0 text-left">
            <span>Local wallet</span>
            <span className="truncate text-xs font-medium text-ink-muted">Preview only. Not a real wallet.</span>
          </span>
        </button>
      ) : null}
      {wallets.length === 0 && !preview ? (
        <p className="text-sm text-ink-muted">No saved wallets yet. Add one with its API URL.</p>
      ) : wallets.length > 0 ? (
        <ul className="grid gap-2" aria-label="Saved wallets">
          {wallets.map((wallet) => (
            <li key={wallet.id} className="relative">
              <button
                type="button"
                className={`flex min-h-12 w-full cursor-pointer items-center rounded-full border border-white/[0.1] bg-surface-elevated py-2 text-left text-sm font-semibold tracking-tight text-ink transition-colors duration-150 hover:border-accent/50 hover:bg-[#1e293b] disabled:cursor-not-allowed disabled:border-line disabled:bg-disabled disabled:text-disabled-ink ${wallet.removable ? "pr-12 pl-5" : "px-5"}`}
                disabled={busy || !ready}
                onClick={() => handleConnect(wallet.id)}
              >
                <span className="grid min-w-0 text-left">
                  <span className="truncate">{wallet.label}</span>
                  {wallet.detail ? (
                    <span className="truncate text-xs font-medium text-ink-muted">{wallet.detail}</span>
                  ) : null}
                </span>
              </button>
              {wallet.removable ? (
                <button
                  type="button"
                  aria-label={`Remove ${wallet.label}`}
                  className="absolute top-1.5 right-2 z-10 inline-flex size-7 cursor-pointer items-center justify-center rounded-full text-lg leading-none text-ink-muted transition-colors hover:bg-surface-sunken hover:text-danger"
                  disabled={busy}
                  onClick={() => handleRemoveWallet(wallet.id)}
                >
                  <span aria-hidden="true">×</span>
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {wallets.length > 0 && !showAddForm ? (
        <button
          type="button"
          className={secondaryButton}
          aria-label="Add a wallet"
          onClick={() => setAdding(true)}
        >
          <span aria-hidden="true">+</span>
          <span className="ml-2">Add</span>
        </button>
      ) : null}
      {showAddForm ? (
        <div className="grid gap-2">
          <label className="text-sm font-bold" htmlFor="remote-label">
            Wallet label
          </label>
          <input
            id="remote-label"
            className="h-12 rounded-md border border-white/15 bg-surface-sunken px-4 text-ink placeholder:text-disabled-ink transition-colors focus:border-accent focus:outline-none"
            value={remoteLabel}
            placeholder="My wallet"
            onChange={(event) => setRemoteLabel(event.target.value)}
          />
          <label className="text-sm font-bold" htmlFor="remote-url">
            Wallet API URL
          </label>
          <input
            id="remote-url"
            className="h-12 rounded-md border border-white/15 bg-surface-sunken px-4 text-ink placeholder:text-disabled-ink transition-colors focus:border-accent focus:outline-none"
            value={remoteUrl}
            placeholder="https://wallet.example.com/api/dapp/v1"
            onChange={(event) => setRemoteUrl(event.target.value)}
          />
          <button
            type="button"
            className={secondaryButton}
            disabled={!remoteUrl.trim()}
            onClick={handleAddWallet}
          >
            Add wallet
          </button>
        </div>
      ) : null}
      {safeApprovalUrl(approvalUrl) ? (
        <a className={primaryButton} href={safeApprovalUrl(approvalUrl)!} target="_blank" rel="noreferrer">
          Open wallet
        </a>
      ) : null}
    </>
  );

  return (
    <>
      {partyLayerEnabled ? (
        <PartyLayerModal
          open={partyLayerOpen}
          onClose={finishPartyLayerDialog}
          onConnect={finishPartyLayerDialog}
        />
      ) : null}
      <dialog
      ref={dialogRef}
      className="vt-dialog"
      aria-labelledby="wallet-dialog-title"
      onClose={handleDialogClose}
    >
      <div className="grid gap-5">
        <h2 id="wallet-dialog-title" className="text-[1.8rem] leading-tight font-bold tracking-tight text-primary">
          {title}
        </h2>
        <p className="text-sm text-ink-muted">
          {showChooser ? "Connect your wallet." : "This wallet will approve the purchase."}
        </p>
        {!ready ? <p className="text-sm text-ink-muted">Starting wallet SDK…</p> : null}
        {error ? <p className="text-sm text-danger">{error}</p> : null}
        {connection?.isConnected && connection.isNetworkConnected === false ? (
          <p className="text-sm text-danger">
            Wallet is not connected to a Canton network ({connection.networkReason ?? "network unavailable"}).
          </p>
        ) : null}
        {!showChooser && primaryAccount?.partyId ? (
          <div className="grid gap-2 rounded-md border border-line bg-surface-sunken p-4">
            <p className="font-mono text-sm break-all text-ink">{primaryAccount.partyId}</p>
            <p className="text-sm text-ink-muted">
              {loading
                ? "Reading balance…"
                : balanceError
                  ? balanceError
                  : totalCc !== null
                    ? `${totalCc.toFixed(4)} CC unlocked`
                    : "Balance unavailable"}
            </p>
            {status?.provider ? (
              <p className="text-sm text-ink-muted">
                {status.provider.id} · dapp-sdk {SDK_VERSION}
              </p>
            ) : null}
          </div>
        ) : null}
        {showChooser ? (
          <div className="grid gap-3">
            {partyLayerEnabled ? (
              <>
                {error ? (
                  <button
                    type="button"
                    className={secondaryButton}
                    disabled={busy}
                    onClick={() => void disconnectWallet()}
                  >
                    Disconnect
                  </button>
                ) : null}
                <button
                  type="button"
                  className={primaryButton}
                  disabled={busy || !ready}
                  onClick={handleOpenPartyLayer}
                >
                  Connect Wallet
                </button>
                <details ref={detailsRef} open={expanded}>
                  <summary
                    className="flex h-12 cursor-pointer list-none items-center justify-center rounded-full border border-white/12 bg-surface-elevated px-5 text-sm font-semibold tracking-tight text-ink transition-colors duration-150 hover:border-white/25 hover:bg-[#1e293b] [&::-webkit-details-marker]:hidden"
                    onClick={toggle}
                  >
                    Other connection methods
                  </summary>
                  <div ref={disclosureBodyRef}>
                    <div className="grid gap-3 pt-3">{legacyChooser}</div>
                  </div>
                </details>
              </>
            ) : (
              legacyChooser
            )}
          </div>
        ) : (
          <div className="grid gap-3">
            {balanceError && status?.provider?.id === "loop" ? (
              <button
                type="button"
                className={primaryButton}
                disabled={busy}
                onClick={handleReconnectLoop}
              >
                Reconnect Loop
              </button>
            ) : null}
            {balanceError ? (
              <button
                type="button"
                className={status?.provider?.id === "loop" ? secondaryButton : primaryButton}
                disabled={busy || loading}
                onClick={() => void refresh()}
              >
                Check balance
              </button>
            ) : null}
            <button
              type="button"
              className={primaryButton}
              disabled={busy || !ready}
              onClick={handleSwitchWallet}
            >
              Switch wallet
            </button>
            <button
              type="button"
              className={secondaryButton}
              disabled={busy}
              onClick={() => void disconnectWallet()}
            >
              Disconnect
            </button>
          </div>
        )}
        <button type="button" className={ghostButton} onClick={onClose}>
          Close
        </button>
      </div>
    </dialog>
    </>
  );
}
