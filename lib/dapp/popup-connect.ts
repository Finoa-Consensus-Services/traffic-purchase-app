export const WALLET_WINDOW_CLOSED_MESSAGE =
  "The wallet window was closed. Try connecting again.";

export const WALLET_POPUP_CLOSE_POLL_MS = 100;
export const WALLET_POPUP_CLOSE_GRACE_MS = 400;

export type PopupHandle = {
  readonly closed: boolean;
};

export type WalletConnectRaceResult<T> =
  | { status: "settled"; value: T }
  | { status: "approval"; approvalUrl: string }
  | { status: "closed" };

/**
 * The remote CIP-0103 connect call waits five minutes for `statusChanged` and
 * never notices a closed login window. That holds the chooser's busy lock.
 * A short grace lets a wallet that closes itself after a successful login win;
 * an auth success message keeps the attempt alive until the SDK finishes.
 */
export function raceWalletConnect<T>(input: {
  connect: Promise<T>;
  approval?: Promise<string>;
  popup: () => PopupHandle | null;
  authenticated?: () => boolean;
  pollMs?: number;
  graceMs?: number;
}): { promise: Promise<WalletConnectRaceResult<T>>; stop: () => void } {
  const pollMs = input.pollMs ?? WALLET_POPUP_CLOSE_POLL_MS;
  const graceMs = input.graceMs ?? WALLET_POPUP_CLOSE_GRACE_MS;
  const authenticated = input.authenticated ?? (() => false);
  let stopped = false;
  let pollTimer: ReturnType<typeof setInterval> | undefined;
  let graceTimer: ReturnType<typeof setTimeout> | undefined;

  const stop = () => {
    stopped = true;
    if (pollTimer) clearInterval(pollTimer);
    if (graceTimer) clearTimeout(graceTimer);
    pollTimer = undefined;
    graceTimer = undefined;
  };

  const closed = new Promise<WalletConnectRaceResult<T>>((resolve) => {
    const armGrace = () => {
      if (stopped || graceTimer) return;
      if (pollTimer) clearInterval(pollTimer);
      pollTimer = undefined;
      graceTimer = setTimeout(() => {
        if (stopped || authenticated()) return;
        resolve({ status: "closed" });
      }, graceMs);
    };

    const check = () => {
      if (stopped) return;
      const popup = input.popup();
      if (!popup?.closed) return;
      if (authenticated()) {
        if (pollTimer) clearInterval(pollTimer);
        pollTimer = undefined;
        if (graceTimer) clearTimeout(graceTimer);
        graceTimer = undefined;
        return;
      }
      armGrace();
    };

    pollTimer = setInterval(check, pollMs);
    check();
  });

  const racers: Promise<WalletConnectRaceResult<T>>[] = [
    input.connect.then((value) => ({ status: "settled", value })),
    closed,
  ];
  if (input.approval) {
    racers.push(
      input.approval.then((approvalUrl) => ({ status: "approval", approvalUrl })),
    );
  }

  return {
    promise: Promise.race(racers).finally(stop),
    stop,
  };
}
