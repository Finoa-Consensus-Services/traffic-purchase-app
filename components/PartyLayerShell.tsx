"use client";

import { useMemo, type ReactNode } from "react";
import { darkTheme, PartyLayerKit } from "@partylayer/react";
import { createTransactionJournal } from "@partylayer/react/journal";
import type { AppNetwork } from "@/lib/app-network";
import { buildAdditionalPartyLayerAdapters } from "@/lib/dapp/config";

const partyLayerDarkTheme = darkTheme({
  accentColor: "#3B82F6",
  accentColorForeground: "#FFFFFF",
  borderRadius: "large",
  overlayBlur: "small",
  colors: {
    primary: "#3B82F6",
    primaryHover: "#2563EB",
    primaryForeground: "#FFFFFF",
    background: "#0F141E",
    surface: "#161E2E",
    text: "#F1F5F9",
    textSecondary: "#94A3B8",
    border: "rgba(148, 163, 184, 0.16)",
    error: "#F87171",
    errorBg: "rgba(248, 113, 113, 0.12)",
    warning: "#FBBF24",
    warningBg: "rgba(251, 191, 36, 0.12)",
    overlay: "rgba(5, 7, 12, 0.78)",
  },
});

export function PartyLayerShell({
  children,
  appNetwork = "devnet",
}: {
  children: ReactNode;
  appNetwork?: AppNetwork;
}) {
  const additionalAdapters = useMemo(
    () => buildAdditionalPartyLayerAdapters(appNetwork),
    [appNetwork],
  );
  const transactionJournal = useMemo(() => {
    if (typeof window === "undefined") return undefined;
    try {
      return createTransactionJournal({
        namespace: `traffic-purchase:${appNetwork}`,
        storage: window.localStorage,
      });
    } catch {
      return undefined;
    }
  }, [appNetwork]);

  return (
    <PartyLayerKit
      network={appNetwork}
      channel="beta"
      appName="Traffic purchase"
      layout="wide"
      theme={partyLayerDarkTheme}
      additionalAdapters={additionalAdapters}
      transactionJournal={transactionJournal}
    >
      {children}
    </PartyLayerKit>
  );
}
