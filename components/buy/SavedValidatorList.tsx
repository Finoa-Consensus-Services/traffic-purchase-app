"use client";

import { useState } from "react";
import { useSmoothSize } from "@/components/buy/useSmoothSize";
import type { SavedValidator } from "@/lib/validator/address-book";

const secondaryButton =
  "inline-flex h-12 cursor-pointer items-center justify-center rounded-full border border-white/12 bg-surface-elevated px-5 text-sm font-semibold tracking-tight text-ink transition-all duration-150 hover:border-white/25 hover:bg-[#1e293b] active:scale-[0.98] disabled:cursor-not-allowed disabled:border-line disabled:bg-disabled disabled:text-disabled-ink disabled:active:scale-100";

function shortParty(account: string) {
  const value = account.trim();
  const start = 6;
  const end = 4;
  if (value.length <= start + end + 1) return value;
  return `${value.slice(0, start)}…${value.slice(-end)}`;
}

export function SavedValidatorList({
  saved,
  disabled,
  onUse,
  onRename,
  onRemove,
  className = "",
}: {
  saved: readonly SavedValidator[];
  disabled: boolean;
  onUse: (memberId: string) => void;
  onRename: (memberId: string, label: string) => string | null;
  onRemove: (memberId: string) => string | null;
  className?: string;
}) {
  const { ref: cardRef } = useSmoothSize<HTMLDivElement>();
  const [query, setQuery] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const needle = query.trim().toLowerCase();
  const visible = needle
    ? saved.filter(
        (entry) =>
          entry.label.toLowerCase().includes(needle) ||
          entry.memberId.toLowerCase().includes(needle),
      )
    : saved;

  function startEdit(entry: SavedValidator) {
    setEditingId(entry.memberId);
    setEditLabel(entry.label);
    setEditError(null);
    setListError(null);
  }

  function commitEdit(memberId: string) {
    const error = onRename(memberId, editLabel);
    if (error) {
      setEditError(error);
      return;
    }
    setEditingId(null);
    setEditError(null);
  }

  return (
    <aside className={className} aria-labelledby="saved-validators-label">
      <div
        ref={cardRef}
        className="flex max-h-[calc(100dvh-8rem)] flex-col gap-3 overflow-hidden rounded-xl border border-white/[0.09] bg-surface p-4 panel-shadow"
      >
        <h2 id="saved-validators-label" className="shrink-0 text-base font-bold tracking-tight text-primary">
          Saved validators
        </h2>
        <div className="grid shrink-0 gap-1.5">
          <label className="text-sm font-bold text-ink" htmlFor="saved-validator-search">
            Search
          </label>
          <input
            id="saved-validator-search"
            type="search"
            className="h-12 w-full rounded-md border border-white/15 bg-surface-sunken px-4 text-ink placeholder:text-disabled-ink transition-colors focus:border-accent focus:outline-none"
            value={query}
            placeholder="Name or id"
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        {saved.length === 0 ? (
          <p className="text-sm text-ink-muted">No saved validators yet.</p>
        ) : visible.length === 0 ? (
          <p className="text-sm text-ink-muted">No matches.</p>
        ) : (
          <ul aria-label="Saved validators" className="grid min-h-0 gap-2 overflow-y-auto">
            {visible.map((entry) => (
              <li key={entry.memberId}>
                {editingId === entry.memberId ? (
                  <div className="grid gap-2">
                    <label className="text-sm font-bold" htmlFor={`rename-${entry.memberId}`}>
                      Name for {entry.label}
                    </label>
                    <input
                      id={`rename-${entry.memberId}`}
                      className="h-12 min-w-0 rounded-md border border-white/15 bg-surface-sunken px-4 text-ink transition-colors focus:border-accent focus:outline-none"
                      value={editLabel}
                      autoComplete="off"
                      spellCheck={false}
                      onChange={(event) => setEditLabel(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key !== "Enter") return;
                        event.preventDefault();
                        commitEdit(entry.memberId);
                      }}
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        className={`${secondaryButton} shrink-0`}
                        aria-label={`Save name for ${entry.label}`}
                        disabled={disabled}
                        onClick={() => commitEdit(entry.memberId)}
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        className={`${secondaryButton} shrink-0`}
                        disabled={disabled}
                        onClick={() => {
                          setEditingId(null);
                          setEditError(null);
                        }}
                      >
                        Cancel
                      </button>
                    </div>
                    {editError ? <p className="text-sm text-ink-muted">{editError}</p> : null}
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      className="flex min-h-12 min-w-0 flex-1 cursor-pointer items-center rounded-full border border-white/[0.09] bg-surface-sunken px-4 py-2 text-left text-sm tracking-tight text-ink transition-all duration-150 hover:border-accent/45 hover:bg-surface-elevated disabled:cursor-not-allowed disabled:border-line disabled:bg-disabled disabled:text-disabled-ink"
                      title={entry.memberId}
                      disabled={disabled}
                      onClick={() => onUse(entry.memberId)}
                    >
                      <span className="grid min-w-0 text-left">
                        <span className="truncate font-semibold">{entry.label}</span>
                        <span className="truncate font-mono text-xs font-medium text-ink-muted">
                          {shortParty(entry.memberId)}
                        </span>
                      </span>
                    </button>
                    <button
                      type="button"
                      className="inline-flex h-12 shrink-0 cursor-pointer items-center justify-center rounded-full px-2 text-sm font-semibold text-ink-muted transition-colors duration-150 hover:text-accent-light"
                      aria-label={`Edit ${entry.label}`}
                      disabled={disabled}
                      onClick={() => startEdit(entry)}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove ${entry.label}`}
                      className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-lg leading-none text-ink-muted transition-colors hover:bg-surface-elevated hover:text-danger"
                      disabled={disabled}
                      onClick={() => {
                        const error = onRemove(entry.memberId);
                        setListError(error);
                      }}
                    >
                      <span aria-hidden="true">×</span>
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {listError ? <p className="text-sm text-ink-muted">{listError}</p> : null}
      </div>
    </aside>
  );
}
