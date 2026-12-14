"use client";

import { useCallback, useId, useRef, useState } from "react";
import {
  ChevronIcon,
  listboxOptionClass,
  POPOVER_SURFACE_CLASS,
  useOverlayDismiss,
} from "@/components/buy/useOverlayDismiss";

export function NetworkMenu({
  value,
  options,
  onChange,
}: {
  value: string;
  options: string[];
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const label = value || "Network";
  const close = useCallback(() => setOpen(false), []);

  useOverlayDismiss(rootRef, open, close);

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        className="inline-flex h-12 max-w-52 cursor-pointer items-center gap-2 rounded-full border border-white/12 bg-surface-sunken px-4 text-sm font-semibold tracking-tight text-ink transition-colors duration-150 hover:border-white/25 hover:bg-surface-elevated/60"
        aria-label="Network"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((current) => !current)}
      >
        <span className="truncate font-mono">{label}</span>
        <ChevronIcon open={open} />
      </button>
      {open ? (
        <ul
          id={listId}
          role="listbox"
          aria-label="Network"
          className={`popover-in absolute top-[calc(100%+0.5rem)] left-0 z-40 min-w-full p-1 ${POPOVER_SURFACE_CLASS}`}
        >
          {options.map((option) => {
            const selected = option === value;
            return (
              <li key={option}>
                <button
                  type="button"
                  role="option"
                  aria-selected={selected}
                  className={listboxOptionClass(selected)}
                  onClick={() => {
                    onChange(option);
                    setOpen(false);
                  }}
                >
                  <span className="max-w-64 truncate font-mono">{option}</span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
