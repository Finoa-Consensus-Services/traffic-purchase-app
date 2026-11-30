type ValaConnectionLike = {
  isConnected?: unknown;
  reason?: unknown;
};

export function failedValaConnectionReason(result: unknown): string | null {
  if (
    typeof result !== "object" ||
    result === null ||
    !("isConnected" in result) ||
    (result as ValaConnectionLike).isConnected !== false
  ) {
    return null;
  }
  const reason = (result as ValaConnectionLike).reason;
  return typeof reason === "string" && reason.trim()
    ? reason
    : "Vala reported that the wallet session is not connected. Try again to sign in.";
}
