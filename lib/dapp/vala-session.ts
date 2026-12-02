export const VALA_DEVNET_SESSION_KEY =
  "vala-dapp-sdk:https://dev.vala-wallet.cc";

type SessionStorage = Pick<Storage, "removeItem">;

function browserSessionStorage(): SessionStorage | null {
  if (typeof localStorage === "undefined") return null;
  return localStorage;
}

/**
 * Vala caches its login token both in localStorage and in its provider instance.
 * Clear the persisted half before PartyLayer recreates the official provider.
 */
export function clearValaDevnetSession(
  storage: SessionStorage | null = browserSessionStorage(),
): void {
  if (!storage) return;
  try {
    storage.removeItem(VALA_DEVNET_SESSION_KEY);
  } catch {
    // A blocked storage backend must not prevent wallet switching.
  }
}
