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

export function wrapValaProviderForPartyLayer(
  provider: OfficialProvider,
  options: ValaProviderOptions = {},
): OfficialProvider {
  return {
    request(args) {
      const response = provider.request(args);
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
