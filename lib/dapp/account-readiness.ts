type LedgerAccount = {
  partyId?: string;
  status?: string;
  disabled?: boolean;
};

/**
 * CIP-0103 names a party `initializing` until it is `allocated`. The wallet
 * SDK this app uses reports `initialized`, `allocated`, or `removed`. A
 * connected party is readable in every state except a removed or disabled
 * account. Gating reads on `allocated` alone skips Console and any other
 * wallet that still reports `initialized` for a party that is already on
 * the ledger.
 */
export function ledgerAccountBlockReason(
  account: LedgerAccount | null | undefined,
): string | null {
  if (!account?.partyId) return null;
  if (account.disabled) {
    return "This wallet account is disabled. Enable it in the wallet, then try again.";
  }
  if (account.status === "removed") {
    return "This party was removed from the wallet.";
  }
  return null;
}

export function canReadLedgerAccount(
  account: LedgerAccount | null | undefined,
): boolean {
  return Boolean(account?.partyId) && ledgerAccountBlockReason(account) === null;
}
