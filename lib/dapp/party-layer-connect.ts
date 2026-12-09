let connectsInFlight = 0;

/**
 * Count PartyLayer connect attempts. A disconnect event fired while one is
 * open is the previous session stepping aside, not a reason to destroy the
 * client. Destroying it aborts the handshake after Console has already
 * marked this site connected.
 */
export function trackPartyLayerConnect<T>(connect: () => Promise<T>): Promise<T> {
  connectsInFlight += 1;
  return connect().finally(() => {
    connectsInFlight -= 1;
  });
}

export function partyLayerConnectInFlight(): boolean {
  return connectsInFlight > 0;
}

export function shouldResetPartyLayerClientOnDisconnect(): boolean {
  return !partyLayerConnectInFlight();
}
