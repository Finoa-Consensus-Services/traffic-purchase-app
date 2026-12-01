import type { OfficialProvider } from "@partylayer/core";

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
 * PartyLayer forwards `resource` and drops `query`. Vala reads `query` the same
 * way a direct CIP-0103 call does, so a completions request without it returns
 * only an offset checkpoint.
 */
export function ledgerApiArgsForVala<T extends LedgerArgs>(args: T): T {
  if (args.method !== "ledgerApi" || !args.params || typeof args.params !== "object") {
    return args;
  }
  const params = args.params as { resource?: unknown; query?: unknown };
  if (typeof params.resource !== "string" || !params.resource.includes("?")) return args;
  const [resource, search] = params.resource.split("?", 2);
  const query: Record<string, string> = {};
  if (params.query && typeof params.query === "object") {
    for (const [key, value] of Object.entries(params.query as Record<string, unknown>)) {
      if (typeof value === "string") query[key] = value;
    }
  }
  for (const [key, value] of new URLSearchParams(search)) {
    query[key] = value;
  }
  return {
    ...args,
    params: {
      ...params,
      resource,
      query,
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
