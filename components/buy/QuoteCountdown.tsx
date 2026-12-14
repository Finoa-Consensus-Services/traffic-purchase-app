"use client";

import { formatQuoteCountdown, type QuoteValidityState } from "@/lib/purchase/quote-validity";

const TONE: Record<QuoteValidityState, string> = {
  ready: "border-white/[0.08] bg-surface-elevated/70 text-ink-muted",
  warning: "border-warning/30 bg-warning/10 text-warning",
  blocked: "border-danger/30 bg-danger/10 text-danger",
  expired: "border-danger/30 bg-danger/10 text-danger",
  invalid: "border-danger/30 bg-danger/10 text-danger",
};

type QuoteCountdownProps = {
  state: QuoteValidityState;
  remainingMs: number | null;
};

export const QuoteCountdown = ({ state, remainingMs }: QuoteCountdownProps) => {
  const label = formatQuoteCountdown(state, remainingMs);

  return (
    <span
      data-quote-state={state}
      aria-hidden="true"
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-xs font-semibold tracking-tight tabular-nums transition-colors duration-200 ${TONE[state]}`}
    >
      {state === "warning" ? (
        <span className="status-breathe size-1.5 rounded-full bg-warning" />
      ) : null}
      {label}
    </span>
  );
};
