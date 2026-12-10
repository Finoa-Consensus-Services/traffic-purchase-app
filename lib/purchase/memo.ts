import { rawSynchronizerId } from "@/lib/purchase/synchronizer-id";

export type TrafficPurchaseMemoInput = {
  memberId: string;
  synchronizerId: string;
  migrationId: number;
  forfeitValidatorRewardCoupon?: boolean;
};

/** Splice reads `synchronizer-id` from the memo as an exact string. */
export function memoWithRawSynchronizerId(memo: string): string {
  return memo.replace(
    /(synchronizer-id=)([^&]*)/g,
    (_match, prefix: string, value: string) =>
      `${prefix}${rawSynchronizerId(value)}`,
  );
}

/** Escape query separators without encoding `:`, which is part of the id. */
function memoField(value: string): string {
  return value.replace(/%/g, "%25").replace(/&/g, "%26").replace(/=/g, "%3D");
}

export function buildTrafficPurchaseMemo(input: TrafficPurchaseMemoInput): string {
  const fields: Array<[string, string]> = [
    ["member-id", input.memberId],
    ["synchronizer-id", rawSynchronizerId(input.synchronizerId)],
    ["migration-id", String(input.migrationId)],
  ];
  if (input.forfeitValidatorRewardCoupon !== false) {
    fields.push(["forfeit-validator-reward-coupon", "true"]);
  }
  const query = fields
    .map(([key, value]) => `${key}=${memoField(value)}`)
    .join("&");
  return `splice/memo:${query}`;
}

/** Verify that a memo has the required traffic-purchase fields and integer migration id. */
export function isTrafficPurchaseMemo(memo: string): boolean {
  if (!memo.startsWith("splice/memo:")) return false;
  const query = memo.slice("splice/memo:".length);
  if (!query) return false;
  const params = new Map<string, string>();
  for (const part of query.split("&")) {
    const eq = part.indexOf("=");
    if (eq <= 0) return false;
    const key = part.slice(0, eq);
    const value = part.slice(eq + 1);
    if (!value) return false;
    params.set(key, value);
  }
  const memberId = params.get("member-id") ?? "";
  const synchronizerId = params.get("synchronizer-id") ?? "";
  const migrationId = params.get("migration-id") ?? "";
  return (
    memberId.length > 0 &&
    synchronizerId.length > 0 &&
    /^\d+$/.test(migrationId)
  );
}
