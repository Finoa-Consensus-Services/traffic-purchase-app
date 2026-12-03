"use client";

import { useEffect, useState } from "react";
import { WalletModal } from "@partylayer/react";
import { installPopupCapture } from "@/lib/dapp/popup-capture";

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
    </>
  );
}
