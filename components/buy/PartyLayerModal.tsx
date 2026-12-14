"use client";

import { useEffect, useState } from "react";
import { WalletModal } from "@partylayer/react";
import { OpenWalletLink } from "@/components/buy/OpenWalletLink";
import { installPopupCapture } from "@/lib/dapp/tx-match";
import { safeApprovalUrl } from "@/lib/local-preview";

export function PartyLayerModal({
  open,
  onClose,
  onConnect,
}: {
  open: boolean;
  onClose: () => void;
  onConnect?: () => void;
}) {
  const [approvalUrl, setApprovalUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const stop = installPopupCapture((url) => {
      const safe = safeApprovalUrl(url);
      if (safe) setApprovalUrl(safe);
    });
    return () => {
      stop();
      setApprovalUrl(null);
    };
  }, [open]);

  return (
    <>
      <WalletModal
        isOpen={open}
        onClose={onClose}
        onConnect={onConnect ? () => onConnect() : undefined}
      />
      {open ? (
        <OpenWalletLink
          url={approvalUrl}
          className="fixed right-4 bottom-4 z-[100] inline-flex h-12 items-center justify-center rounded-full bg-accent px-5 text-sm font-semibold tracking-tight text-accent-ink btn-primary-shadow transition-all duration-150 hover:bg-accent-strong active:scale-[0.98]"
        />
      ) : null}
    </>
  );
}
