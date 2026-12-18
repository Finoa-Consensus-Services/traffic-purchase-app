"use client";

import dynamic from "next/dynamic";
import type { ReactNode } from "react";
import { AppNetworkProvider } from "@/components/AppNetworkProvider";
import { CookieConsentProvider } from "@/components/site/CookieConsent";
import type { AppNetwork } from "@/lib/app-network";

const WalletProviders = dynamic(
  () => import("@/components/WalletProviders").then((mod) => mod.WalletProviders),
  { ssr: false },
);

export function ClientProviders({
  children,
  appOrigin,
  appNetwork,
  displayNetwork = appNetwork,
  homeHref,
}: {
  children: ReactNode;
  appOrigin: string;
  appNetwork: AppNetwork;
  displayNetwork?: AppNetwork;
  homeHref?: string;
}) {
  return (
    <AppNetworkProvider
      network={appNetwork}
      displayNetwork={displayNetwork}
      homeHref={homeHref}
    >
      <CookieConsentProvider>
        <WalletProviders appOrigin={appOrigin} appNetwork={appNetwork}>
          {children}
        </WalletProviders>
      </CookieConsentProvider>
    </AppNetworkProvider>
  );
}
