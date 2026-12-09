type SignatureListener = (commandId: string) => void;

const listeners = new Set<SignatureListener>();

/**
 * A wallet signature approval is CIP-0103 `txChanged` status `signed` with
 * `signature`, `signedBy`, and `party`. Loop emits that only after those three
 * check out. A signed status missing any of them is not approval.
 */
export function signatureApprovalCommandId(event: unknown): string | null {
  if (!event || typeof event !== "object") return null;
  const record = event as {
    status?: unknown;
    commandId?: unknown;
    payload?: unknown;
  };
  if (record.status !== "signed" || typeof record.commandId !== "string") return null;
  if (record.commandId.length === 0) return null;
  const payload = record.payload;
  if (!payload || typeof payload !== "object") return null;
  const signed = payload as { signature?: unknown; signedBy?: unknown; party?: unknown };
  if (typeof signed.signature !== "string" || signed.signature.length === 0) return null;
  if (typeof signed.signedBy !== "string" || signed.signedBy.length === 0) return null;
  if (typeof signed.party !== "string" || signed.party.length === 0) return null;
  return record.commandId;
}

export function reportWalletSignatureApproval(event: unknown): void {
  const commandId = signatureApprovalCommandId(event);
  if (!commandId) return;
  for (const listener of listeners) listener(commandId);
}

export function subscribeWalletSignatureApproval(listener: SignatureListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
