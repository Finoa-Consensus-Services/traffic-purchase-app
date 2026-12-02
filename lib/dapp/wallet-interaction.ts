import {
  providerFailureDiagnostic,
  type ProviderFailureDiagnostic,
  type WalletFailurePhase,
} from "@/lib/dapp/errors";

export const WALLET_INTERACTION_EVENT = "traffic-purchase:wallet-interaction";

export type WalletInteraction = {
  walletId: string;
  approvalUrl?: string;
  error?: string;
  failure?: ProviderFailureDiagnostic;
};

export const reportWalletInteraction = (detail: WalletInteraction): void => {
  if (
    typeof window === "undefined" ||
    typeof window.dispatchEvent !== "function"
  ) {
    return;
  }
  window.dispatchEvent(
    new CustomEvent<WalletInteraction>(WALLET_INTERACTION_EVENT, { detail }),
  );
};

export const reportWalletFailure = (
  walletId: string,
  phase: WalletFailurePhase,
  error: unknown,
): ProviderFailureDiagnostic => {
  const failure = providerFailureDiagnostic(walletId, phase, error);
  reportWalletInteraction({
    walletId,
    error: failure.summary,
    failure,
  });
  return failure;
};

export const subscribeWalletInteractions = (
  listener: (detail: WalletInteraction) => void,
): (() => void) => {
  if (typeof window === "undefined") return () => {};
  const handleInteraction = (event: Event) => {
    listener((event as CustomEvent<WalletInteraction>).detail);
  };
  window.addEventListener(WALLET_INTERACTION_EVENT, handleInteraction);
  return () =>
    window.removeEventListener(WALLET_INTERACTION_EVENT, handleInteraction);
};
