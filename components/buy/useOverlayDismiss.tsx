"use client";

import { useEffect, type RefObject } from "react";

export const POPOVER_SURFACE_CLASS =
  "rounded-md border border-white/12 bg-[#131b2b]/95 backdrop-blur-xl bar-shadow";

export function listboxOptionClass(selected: boolean) {
  return `flex min-h-10 w-full cursor-pointer items-center justify-between gap-3 rounded-sm px-3 text-left text-sm font-semibold tracking-tight transition-colors duration-150 ${
    selected ? "bg-accent text-accent-ink" : "text-ink hover:bg-surface-elevated"
  }`;
}

export function useOverlayDismiss(
  rootRef: RefObject<HTMLElement | null>,
  open: boolean,
  onDismiss: () => void,
  pointerEvent: "mousedown" | "pointerdown" = "mousedown",
) {
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent | PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) onDismiss();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onDismiss();
    };
    document.addEventListener(pointerEvent, onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener(pointerEvent, onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [onDismiss, open, pointerEvent, rootRef]);
}

export function ChevronIcon({ open }: { open: boolean }) {
  return (
    <svg
      className={`h-2 w-3 shrink-0 text-ink-muted transition-transform duration-150 ${open ? "rotate-180" : ""}`}
      viewBox="0 0 12 8"
      aria-hidden="true"
    >
      <path
        d="M1 1.5 6 6.5 11 1.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}
