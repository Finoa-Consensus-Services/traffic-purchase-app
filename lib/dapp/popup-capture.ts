import { trackPopupOpen } from "@/lib/dapp/tx-match";

/** Watch window.open for a blocked wallet URL, and for a window the user can close. */
export function installPopupCapture(
  onUrl: (url: string) => void,
  onOpened?: (popup: Window) => void,
) {
  if (typeof window === "undefined") return () => {};
  const original = window.open.bind(window);
  window.open = trackPopupOpen(original, onUrl, onOpened) as typeof window.open;
  return () => {
    window.open = original;
  };
}
