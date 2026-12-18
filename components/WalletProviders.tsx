"use client";

import dynamic from "next/dynamic";
import type { ReactNode } from "react";
import { DappProvider } from "@/components/DappProvider";
import { AmuletBalanceProvider } from "@/hooks/useAmuletBalance";
import type { AppNetwork } from "@/lib/app-network";

const PartyLayerShell = dynamic(
  () => import("@/components/PartyLayerShell").then((mod) => mod.PartyLayerShell),
  { ssr: false },
);

export function WalletProviders({
  children,
  appNetwork,
}: {
  children: ReactNode;
  appOrigin: string;
  appNetwork: AppNetwork;
}) {
  return (
    <PartyLayerShell appNetwork={appNetwork}>
      <DappProvider>
        <AmuletBalanceProvider>{children}</AmuletBalanceProvider>
      </DappProvider>
    </PartyLayerShell>
  );
}
