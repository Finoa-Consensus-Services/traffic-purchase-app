import type { OfficialProvider } from "@partylayer/core";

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

export function wrapValaProviderForPartyLayer(
  provider: OfficialProvider,
): OfficialProvider {
  return {
    request(args) {
      const response = provider.request(args);
      return args?.method === "connect"
        ? response.then(acceptedConnectResult)
        : response;
    },
    on: (event, listener) => provider.on(event, listener),
    emit: (event, ...args) => provider.emit(event, ...args),
    removeListener: (event, listener) =>
      provider.removeListener(event, listener),
  };
}
