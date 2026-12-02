"use client";

import { useEffect, useState } from "react";
import { WalletModal } from "@partylayer/react";
import { installPopupCapture } from "@/lib/dapp/popup-capture";
import { useDappContext } from "@/components/DappProvider";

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
  const { error } = useDappContext();

  useEffect(() => {
    if (!open) {
      setApprovalUrl(null);
      return;
    }
    return installPopupCapture(setApprovalUrl);
  }, [open]);

  return (
    <>
      <WalletModal
        isOpen={open}
        onClose={onClose}
        onConnect={onConnect ? () => onConnect() : undefined}
      />
      {open && approvalUrl ? (
        <a
          className="fixed right-4 bottom-4 z-[100] inline-flex h-12 items-center justify-center rounded-full bg-accent px-5 text-sm font-bold text-white"
          href={approvalUrl}
          target="_blank"
          rel="noreferrer"
        >
          Open wallet
        </a>
      ) : null}
      {open && error ? (
        <div
          className="fixed right-4 bottom-20 z-[110] max-w-md rounded-2xl border border-danger/30 bg-white p-4 text-sm shadow-xl"
          role="alert"
        >
          <p className="font-bold text-danger">Wallet diagnostic</p>
          <p className="mt-1 text-ink-muted">{error}</p>
        </div>
      ) : null}
    </>
  );
}
