"use client";

import { WalletModal } from "@partylayer/react";

export function PartyLayerModal({
  open,
  onClose,
  onConnect,
}: {
  open: boolean;
  onClose: () => void;
  onConnect?: () => void;
}) {
  return (
    <WalletModal
      isOpen={open}
      onClose={onClose}
      onConnect={onConnect ? () => onConnect() : undefined}
      walletConnectSetup={{ status: "ready", projectId: "" }}
    />
  );
}
