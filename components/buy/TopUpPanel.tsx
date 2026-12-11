"use client";

import { useEffect, useRef, useState } from "react";
import { formatCc } from "@/lib/amount-format";
import { isAllowedWidgetUrl, isTrustedTransakEvent } from "@/lib/transak-widget";

const FRAME_HEIGHT = 620;
const ARRIVED_MS = 1500;
const POLL_MS = 10_000;

const primaryButton =
  "inline-flex h-12 w-full items-center justify-center rounded-full bg-accent px-5 text-sm font-bold tracking-tight text-white hover:bg-accent-strong disabled:cursor-not-allowed disabled:bg-disabled disabled:text-disabled-ink";
const secondaryButton =
  "inline-flex h-12 items-center justify-center rounded-full border border-line bg-surface px-5 text-sm font-bold tracking-tight text-primary";

type Phase = "offer" | "loading" | "frame" | "waiting" | "arrived";

type TopUpPanelProps = {
  shortfall: number;
  partyId: string;
  refreshBalance: () => Promise<void>;
  onPinnedChange: (pinned: boolean) => void;
};

export function TopUpPanel({
  shortfall,
  partyId,
  refreshBalance,
  onPinnedChange,
}: TopUpPanelProps) {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [phase, setPhase] = useState<Phase>("offer");
  const [widgetUrl, setWidgetUrl] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const response = await fetch("/api/onramp/transak/session");
        if (!response.ok) {
          if (!cancelled) setEnabled(false);
          return;
        }
        const body = (await response.json()) as { enabled?: boolean };
        if (!cancelled) setEnabled(body.enabled === true);
      } catch {
        if (!cancelled) setEnabled(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (phase !== "frame") return;
    const el = frameRef.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const scrollToFrame = () => {
      el.scrollIntoView({
        block: "start",
        inline: "nearest",
        behavior: reduce ? "auto" : "smooth",
      });
    };
    // The step window eases its height for 500ms. Scroll once the frame is
    // laid out, then again after that ease so the widget stays under the header.
    const frame = window.requestAnimationFrame(scrollToFrame);
    const later = window.setTimeout(scrollToFrame, 520);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(later);
    };
  }, [phase, widgetUrl]);

  useEffect(() => {
    if (phase !== "frame" || !widgetUrl) return;
    const onMessage = (event: MessageEvent) => {
      const frameWindow = iframeRef.current?.contentWindow;
      if (!frameWindow || event.source !== frameWindow) return;
      if (
        !isTrustedTransakEvent({
          eventOrigin: event.origin,
          widgetUrl,
          pageOrigin: window.location.origin,
        })
      ) {
        return;
      }
      const eventId =
        typeof event.data === "object" && event.data !== null && "event_id" in event.data
          ? String((event.data as { event_id?: unknown }).event_id ?? "")
          : "";
      if (eventId === "TRANSAK_ORDER_SUCCESSFUL") {
        onPinnedChange(true);
        setPhase("waiting");
        return;
      }
      if (
        eventId === "TRANSAK_WIDGET_CLOSE" ||
        eventId === "TRANSAK_ORDER_CANCELLED" ||
        eventId === "TRANSAK_ORDER_FAILED"
      ) {
        setNote(
          eventId === "TRANSAK_ORDER_FAILED"
            ? "The top-up did not complete."
            : "The top-up was cancelled.",
        );
        setWidgetUrl(null);
        setPhase("offer");
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [onPinnedChange, phase, widgetUrl]);

  useEffect(() => {
    if (phase !== "waiting") return;
    let cancelled = false;
    const tick = () => {
      if (!cancelled) void refreshBalance();
    };
    tick();
    const id = window.setInterval(tick, POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [phase, refreshBalance]);

  useEffect(() => {
    if (phase === "waiting" && shortfall <= 0) setPhase("arrived");
  }, [phase, shortfall]);

  useEffect(() => {
    if (phase !== "arrived") return;
    const id = window.setTimeout(() => onPinnedChange(false), ARRIVED_MS);
    return () => window.clearTimeout(id);
  }, [onPinnedChange, phase]);

  async function addCc() {
    if (!partyId || shortfall <= 0) return;
    setNote(null);
    setPhase("loading");
    try {
      const response = await fetch("/api/onramp/transak/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ partyId, ccAmount: shortfall }),
      });
      const body = (await response.json()) as { ok?: boolean; widgetUrl?: unknown };
      if (!response.ok || body.ok !== true || typeof body.widgetUrl !== "string") {
        throw new Error("unavailable");
      }
      if (!isAllowedWidgetUrl(body.widgetUrl, window.location.origin)) {
        throw new Error("unexpected");
      }
      setWidgetUrl(body.widgetUrl);
      setPhase("frame");
    } catch {
      setWidgetUrl(null);
      setNote("The card top-up is unavailable right now.");
      setPhase("offer");
    }
  }

  function closeFrame() {
    setWidgetUrl(null);
    setPhase("offer");
    onPinnedChange(false);
  }

  if (enabled !== true) {
    if (shortfall <= 0) return null;
    return (
      <p className="rounded-md bg-accent-soft p-4 font-bold text-primary">
        Need {formatCc(shortfall)} more. Add CC in your wallet, then come back. This app does not take a card payment.
      </p>
    );
  }

  if (phase === "offer" && shortfall <= 0) return null;

  return (
    <div data-topup-phase={phase} className="topup-reveal grid gap-3">
      {phase === "offer" ? (
        <>
          <p className="rounded-md bg-accent-soft p-4 font-bold text-primary">
            Need {formatCc(shortfall)} more. Add CC with a card. It goes to this wallet, and you still sign the traffic purchase.
          </p>
          {note ? <p className="text-sm text-ink-muted">{note}</p> : null}
          <button
            className={primaryButton}
            type="button"
            disabled={!partyId}
            onClick={() => void addCc()}
          >
            Add CC
          </button>
        </>
      ) : null}
      {phase === "loading" ? (
        <div
          aria-busy="true"
          aria-label="Opening card top-up"
          className="rounded-md bg-surface-sunken"
          style={{ height: FRAME_HEIGHT }}
        />
      ) : null}
      {phase === "frame" && widgetUrl ? (
        <div
          ref={frameRef}
          className="grid scroll-mt-[calc(var(--banner-h,0px)+5.5rem)] gap-3"
        >
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-bold text-primary">Add CC</p>
            <button className={secondaryButton} type="button" onClick={closeFrame}>
              Close
            </button>
          </div>
          <iframe
            ref={iframeRef}
            title="Transak"
            src={widgetUrl}
            allow="camera;microphone;payment"
            className="w-full rounded-md border border-line"
            style={{ height: FRAME_HEIGHT }}
          />
        </div>
      ) : null}
      {phase === "waiting" ? (
        <p className="rounded-md bg-accent-soft p-4 font-bold text-primary" aria-live="polite">
          CC is on the way. This page checks your wallet until the balance covers the traffic quote.
        </p>
      ) : null}
      {phase === "arrived" ? (
        <p className="rounded-md bg-accent-soft p-4 font-bold text-primary" aria-live="polite">
          CC arrived.
        </p>
      ) : null}
    </div>
  );
}
