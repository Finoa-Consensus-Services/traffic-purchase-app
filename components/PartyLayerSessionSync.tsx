"use client";

import { useEffect } from "react";
import { useAccount, usePartyLayer, usePartyLayerContext } from "@partylayer/react";
import { toWalletId } from "@partylayer/core";
import { useDappContext } from "@/components/DappProvider";
import { usePartyLayerClientReset } from "@/components/PartyLayerShell";
import { shouldResetPartyLayerClientOnDisconnect } from "@/lib/dapp/party-layer-connect";
import { clearLoopPartyLayerSession } from "@/lib/dapp/loop-cip103-adapter";
import {
  commandIdFromPartyLayerStatus,
  updateIdFromPartyLayerStatus,
} from "@/lib/dapp/party-layer-receipt";
import { isLedgerReadTimeout, phaseFromProviderError } from "@/lib/dapp/errors";
import { reportWalletFailure } from "@/lib/dapp/wallet-interaction";

export function PartyLayerSessionSync() {
  const client = usePartyLayer();
  const { session } = usePartyLayerContext();
  const { isConnected } = useAccount();
  const recognizedSession = session && !session.networkMismatch ? session : null;
  const resetPartyLayerClient = usePartyLayerClientReset();
  const {
    adoptPartyLayerProvider,
    releasePartyLayerProvider,
    registerPartyLayerDisconnect,
    registerPartyLayerReconnect,
    registerPartyLayerSubmit,
  } = useDappContext();

  useEffect(() => {
    registerPartyLayerDisconnect(async () => {
      try {
        await client.disconnect();
      } finally {
        resetPartyLayerClient();
      }
    });
    return () => registerPartyLayerDisconnect(null);
  }, [client, registerPartyLayerDisconnect, resetPartyLayerClient]);

  useEffect(
    () =>
      client.on("session:disconnected", () => {
        if (!shouldResetPartyLayerClientOnDisconnect()) return;
        resetPartyLayerClient();
      }),
    [client, resetPartyLayerClient],
  );

  useEffect(
    () =>
      client.on("error", (event) => {
        if (event.type !== "error" || isLedgerReadTimeout(event.error)) return;
        const partyLayerError = event.error as Error & {
          details?: Record<string, unknown>;
        };
        const details =
          typeof partyLayerError.details === "object" &&
          partyLayerError.details !== null
            ? partyLayerError.details
            : null;
        const walletId =
          details && typeof details.walletId === "string"
            ? details.walletId
            : "wallet";
        reportWalletFailure(
          walletId,
          phaseFromProviderError(
            event.error,
            isConnected ? "submission" : "connection",
          ),
          event.error,
        );
        if (walletId === "vala" && !isConnected) {
          resetPartyLayerClient();
        }
      }),
    [client, isConnected, resetPartyLayerClient],
  );

  useEffect(() => {
    registerPartyLayerReconnect(async (providerId) => {
      try {
        await client.disconnect();
      } catch {
        // A stale wallet transport may reject disconnect; the local session still must reset.
      }
      if (providerId === "loop") clearLoopPartyLayerSession();
      await client.connect({ walletId: toWalletId(providerId) });
    });
    return () => registerPartyLayerReconnect(null);
  }, [client, registerPartyLayerReconnect]);

  useEffect(() => {
    if (!recognizedSession) {
      registerPartyLayerSubmit(null);
      releasePartyLayerProvider();
      return;
    }
    registerPartyLayerSubmit((params) => client.submitTransaction({ signedTx: params }));
    void adoptPartyLayerProvider(client.asProvider());
    return () => registerPartyLayerSubmit(null);
  }, [
    adoptPartyLayerProvider,
    client,
    recognizedSession,
    registerPartyLayerSubmit,
    releasePartyLayerProvider,
  ]);

  useEffect(() => {
    if (!recognizedSession) return;
    return client.on("tx:status", (event) => {
      if (!("status" in event)) return;
      const statusEvent = event as typeof event & { status: string };
      if (statusEvent.status === "rejected" || statusEvent.status === "failed") {
        const commandId = commandIdFromPartyLayerStatus(statusEvent);
        if (!commandId) return;
        client.asProvider().emit("txChanged", {
          status: "failed",
          commandId,
          payload: {
            reason:
              statusEvent.status === "rejected"
                ? "The transaction was rejected."
                : "The transaction failed in the wallet.",
          },
        });
        return;
      }
      const updateId = updateIdFromPartyLayerStatus(statusEvent);
      if (!updateId) return;
      client.asProvider().emit("txChanged", {
        status: "executed",
        commandId: commandIdFromPartyLayerStatus(statusEvent) ?? updateId,
        payload: { updateId, completionOffset: 0 },
      });
    });
  }, [client, recognizedSession]);

  return null;
}
