/** Reserved traffic-purchase receiver from splice #8012. */
export const RESERVED_TRAFFIC_PURCHASE_RECEIVER_PARTY_ID =
  "splice_traffic-manager::1220000000000000000000000000000000000000000000000000000000000000abcd";

const RECEIVER_DOC =
  "https://docs.canton.network/global-synchronizer/deployment/synchronizer-traffic#buying-traffic-with-a-token-standard-transfer";

/** Traffic-purchase receiver. Not an ANS name. */
export type TrafficPurchaseReceiverProbe = {
  status: "configured" | "not-configured";
  partyId: string | null;
  detail: string;
  source: "env" | "reserved" | "none";
};

export function pickTrafficReceiverPartyId(): string {
  const value = process.env.TRAFFIC_PURCHASE_RECEIVER_PARTY_ID?.trim();
  return value && value.length > 0
    ? value
    : RESERVED_TRAFFIC_PURCHASE_RECEIVER_PARTY_ID;
}

export function probeTrafficPurchaseReceiver(): TrafficPurchaseReceiverProbe {
  const partyId = pickTrafficReceiverPartyId();
  const fromEnv = Boolean(process.env.TRAFFIC_PURCHASE_RECEIVER_PARTY_ID?.trim());
  return {
    status: "configured",
    partyId,
    detail: fromEnv
      ? "TRAFFIC_PURCHASE_RECEIVER_PARTY_ID is set (Canton splice_traffic-manager receiver)."
      : `Using the reserved traffic-purchase receiver ${RESERVED_TRAFFIC_PURCHASE_RECEIVER_PARTY_ID}. See ${RECEIVER_DOC}.`,
    source: fromEnv ? "env" : "reserved",
  };
}
