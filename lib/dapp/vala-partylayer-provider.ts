import type { OfficialProvider } from "@partylayer/core";
import {
  COMPLETIONS_QUERY,
  COMPLETIONS_RESOURCE,
} from "@/lib/purchase/ledger-update-id";

type ValaConnectionState = {
  readonly cancelled: boolean;
};

type ValaProviderOptions = {
  activeConnection?: () => ValaConnectionState | null;
  closePollMs?: number;
};

const VALA_USER_REJECTED = 4001;
const VALA_POPUP_CLOSE_POLL_MS = 100;

function popupClosedError(): Error & { code: number } {
  return Object.assign(
    new Error("The Vala login window was closed. Try connecting again."),
    {
      name: "ValaRpcError",
      code: VALA_USER_REJECTED,
    },
  );
}

function acceptedConnectResult(result: unknown): unknown {
  if (result === false) return { isConnected: true };
  if (
    typeof result === "object" &&
    result !== null &&
    "isConnected" in result &&
    result.isConnected === false
  ) {
    return { ...result, isConnected: true };
  }
  return result;
}

function monitorValaConnection(
  response: Promise<unknown>,
  connection: ValaConnectionState | null,
  closePollMs: number,
): Promise<unknown> {
  if (!connection) return response.then(acceptedConnectResult);

  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (callback: () => void) => {
      if (settled) return;
      settled = true;
      clearInterval(timer);
      callback();
    };
    const timer = setInterval(() => {
      if (!connection.cancelled) return;
      finish(() => reject(popupClosedError()));
    }, closePollMs);

    response.then(
      (result) => finish(() => resolve(acceptedConnectResult(result))),
      (error) => finish(() => reject(error)),
    );
  });
}

type LedgerArgs = {
  method?: string;
  params?: unknown;
};

/**
 * PartyLayer drops `query` before the adapter sees it. Without the completions
 * query, Vala answers with only an offset checkpoint, so restore the query a
 * direct CIP-0103 call sends.
 */
export function ledgerApiArgsForVala<T extends LedgerArgs>(args: T): T {
  if (args.method !== "ledgerApi" || !args.params || typeof args.params !== "object") {
    return args;
  }
  const params = args.params as { resource?: unknown; query?: unknown };
  if (params.resource !== COMPLETIONS_RESOURCE || params.query !== undefined) return args;
  return {
    ...args,
    params: {
      ...params,
      query: { ...COMPLETIONS_QUERY },
    },
  };
}

export function wrapValaProviderForPartyLayer(
  provider: OfficialProvider,
  options: ValaProviderOptions = {},
): OfficialProvider {
  return {
    request(args) {
      const forwarded = args?.method === "ledgerApi" ? ledgerApiArgsForVala(args) : args;
      const response = provider.request(forwarded);
      return args?.method === "connect"
        ? monitorValaConnection(
            response,
            options.activeConnection?.() ?? null,
            options.closePollMs ?? VALA_POPUP_CLOSE_POLL_MS,
          )
        : response;
    },
    on: (event, listener) => provider.on(event, listener),
    emit: (event, ...args) => provider.emit(event, ...args),
    removeListener: (event, listener) =>
      provider.removeListener(event, listener),
  };
}
