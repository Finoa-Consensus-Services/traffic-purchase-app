"use client";

import { createContext, useContext, type ReactNode } from "react";
import { appHomeHref, type AppNetwork } from "@/lib/app-network";

type AppNetworkContextValue = {
  network: AppNetwork;
  displayNetwork: AppNetwork;
  homeHref: string;
};

const AppNetworkContext = createContext<AppNetworkContextValue>({
  network: "devnet",
  displayNetwork: "devnet",
  homeHref: appHomeHref("devnet"),
});

export function AppNetworkProvider({
  network,
  displayNetwork = network,
  homeHref = appHomeHref(displayNetwork),
  children,
}: {
  network: AppNetwork;
  displayNetwork?: AppNetwork;
  homeHref?: string;
  children: ReactNode;
}) {
  return (
    <AppNetworkContext.Provider value={{ network, displayNetwork, homeHref }}>
      {children}
    </AppNetworkContext.Provider>
  );
}

export function useAppNetwork(): AppNetwork {
  return useContext(AppNetworkContext).network;
}

export function useDisplayNetwork(): AppNetwork {
  return useContext(AppNetworkContext).displayNetwork;
}

export function useAppHomeHref(): string {
  return useContext(AppNetworkContext).homeHref;
}
