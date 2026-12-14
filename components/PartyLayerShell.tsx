"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  darkTheme,
  PartyLayerLocaleProvider,
  PartyLayerProvider,
  ThemeProvider,
} from "@partylayer/react";
import { createPartyLayer, type PartyLayerClient } from "@partylayer/sdk";
import { trackPartyLayerConnect } from "@/lib/dapp/party-layer-connect";
import { buildPartyLayerAdditionalAdapters } from "@/lib/dapp/party-layer-adapters";
import { includeAnnouncedWallets } from "@/lib/dapp/party-layer-provider";
import { clearValaDevnetSession } from "@/lib/dapp/vala-session";

const PartyLayerResetContext = createContext<() => void>(() => {});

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

export function usePartyLayerClientReset(): () => void {
  return useContext(PartyLayerResetContext);
}

export function PartyLayerShell({
  children,
  walletConnectProjectId,
}: {
  children: ReactNode;
  walletConnectProjectId?: string;
}) {
  const [clientGeneration, setClientGeneration] = useState(0);
  const resetScheduledRef = useRef(false);
  const resetClient = useCallback(() => {
    clearValaDevnetSession();
    if (resetScheduledRef.current) return;
    resetScheduledRef.current = true;
    queueMicrotask(() => {
      resetScheduledRef.current = false;
      setClientGeneration((generation) => generation + 1);
    });
  }, []);
  // Loop's SDK owns one CIP-0103 provider per page. Reuse its adapter when the
  // PartyLayer client resets so a disconnect does not reinitialize that singleton.
  const additionalAdapters = useMemo(
    () => buildPartyLayerAdditionalAdapters(),
    [],
  );
  const client = useMemo(() => {
    const created = createPartyLayer({
      deferInitialization: true,
      network: "devnet",
      channel: "beta",
      additionalAdapters,
      app: {
        name: "Traffic purchase",
        origin: typeof window !== "undefined" ? window.location.origin : undefined,
      },
      walletConnect: walletConnectProjectId ? { projectId: walletConnectProjectId } : undefined,
    });
    const partyLayer = includeAnnouncedWallets(created);
    const connect = partyLayer.connect.bind(partyLayer);
    partyLayer.connect = ((options) =>
      trackPartyLayerConnect(() => connect(options))) as PartyLayerClient["connect"];
    return partyLayer;
  }, [additionalAdapters, clientGeneration, walletConnectProjectId]);
  const mountedClientRef = useRef<PartyLayerClient | null>(null);

  useEffect(() => {
    mountedClientRef.current = client;
    client.initialize();
    return () => {
      mountedClientRef.current = null;
      queueMicrotask(() => {
        if (mountedClientRef.current !== client) client.destroy();
      });
    };
  }, [client]);

  return (
    <PartyLayerLocaleProvider>
      <ThemeProvider theme={partyLayerDarkTheme}>
        <PartyLayerProvider client={client} network="devnet">
          <PartyLayerResetContext.Provider value={resetClient}>
            {children}
          </PartyLayerResetContext.Provider>
        </PartyLayerProvider>
      </ThemeProvider>
    </PartyLayerLocaleProvider>
  );
}
