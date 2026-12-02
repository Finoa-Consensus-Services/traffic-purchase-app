/** A different connected wallet should leave the receipt. An empty id is the gap while switching. */
export function walletSwitchLeavesReceipt(
  receiptPartyId: string | null,
  nextPartyId: string,
): boolean {
  return Boolean(receiptPartyId && nextPartyId && receiptPartyId !== nextPartyId);
}
