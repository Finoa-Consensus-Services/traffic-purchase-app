import { reportWalletInteraction } from "@/lib/dapp/wallet-interaction";

export const VALA_PREPARE_TIMEOUT_MS = 20_000;

export type ValaPopupLike = {
  closed: boolean;
  location: { href: string };
  postMessage: (message: unknown, targetOrigin: string) => void;
  close: () => void;
};

export type ValaPopupTracker = {
  closePending: () => void;
  open: (url: string) => ValaPopupLike | null;
};

const isValaPrepareRequest = (body: BodyInit | null | undefined): boolean => {
  if (typeof body !== "string") return false;
  try {
    const parsed = JSON.parse(body) as { method?: unknown };
    return parsed.method === "prepareExecute" || parsed.method === "signMessage";
  } catch {
    return false;
  }
};

export const createTimedValaFetch = (
  fetchImpl: typeof fetch,
  timeoutMs = VALA_PREPARE_TIMEOUT_MS,
): typeof fetch =>
  async (input, init) => {
    if (!isValaPrepareRequest(init?.body)) return fetchImpl(input, init);

    const controller = new AbortController();
    const handleAbort = () => controller.abort(init?.signal?.reason);
    init?.signal?.addEventListener("abort", handleAbort, { once: true });
    const timer = setTimeout(
      () => controller.abort(new Error("Vala did not return an approval link in time.")),
      timeoutMs,
    );
    try {
      return await fetchImpl(input, { ...init, signal: controller.signal });
    } finally {
      clearTimeout(timer);
      init?.signal?.removeEventListener("abort", handleAbort);
    }
  };

export const createValaPopupTracker = (
  host: string,
  openWindow: (url: string) => ValaPopupLike | null,
): ValaPopupTracker => {
  const pending = new Set<ValaPopupLike>();
  const closePending = () => {
    for (const popup of pending) {
      try {
        popup.close();
      } catch {
        // The popup may already be gone.
      }
    }
    pending.clear();
  };

  return {
    closePending,
    open: (url) => {
      const popup = openWindow(url);
      if (!popup || url !== "about:blank") return popup;
      pending.add(popup);
      return {
        get closed() {
          return popup.closed;
        },
        location: {
          get href() {
            return popup.location.href;
          },
          set href(next: string) {
            const parsed = new URL(next);
            if (parsed.protocol !== "https:" || parsed.origin !== host) {
              throw new Error("Vala returned an unsafe approval URL.");
            }
            reportWalletInteraction({
              walletId: "vala",
              approvalUrl: parsed.toString(),
            });
            popup.location.href = parsed.toString();
          },
        },
        postMessage: (message, targetOrigin) =>
          popup.postMessage(message, targetOrigin),
        close: () => {
          pending.delete(popup);
          popup.close();
        },
      };
    },
  };
};
