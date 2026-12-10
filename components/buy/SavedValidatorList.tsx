"use client";

import { useState } from "react";
import { useSmoothSize } from "@/components/buy/useSmoothSize";
import type { SavedValidator } from "@/lib/validator/address-book";

const secondaryButton =
  "inline-flex h-12 items-center justify-center rounded-full border border-line bg-surface px-5 text-sm font-bold tracking-tight text-primary disabled:cursor-not-allowed disabled:bg-disabled disabled:text-disabled-ink";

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
        className="flex max-h-[calc(100dvh-8rem)] flex-col gap-3 overflow-hidden rounded-xl border border-white/70 bg-surface p-4 panel-shadow"
      >
        <h2 id="saved-validators-label" className="shrink-0 text-base font-bold tracking-tight text-primary">
          Saved validators
        </h2>
        <div className="grid shrink-0 gap-1.5">
          <label className="text-sm font-bold" htmlFor="saved-validator-search">
            Search
          </label>
          <input
            id="saved-validator-search"
            type="search"
            className="h-12 w-full rounded-md border border-line px-4"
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
                      className="h-12 min-w-0 rounded-md border border-line bg-surface px-4"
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
                      className="flex min-h-12 min-w-0 flex-1 items-center rounded-full border border-line bg-surface px-4 py-2 text-left text-sm tracking-tight text-primary disabled:cursor-not-allowed disabled:bg-disabled disabled:text-disabled-ink"
                      title={entry.memberId}
                      disabled={disabled}
                      onClick={() => onUse(entry.memberId)}
                    >
                      <span className="grid min-w-0 text-left">
                        <span className="truncate font-bold">{entry.label}</span>
                        <span className="truncate font-mono text-xs font-medium text-ink-muted">
                          {shortParty(entry.memberId)}
                        </span>
                      </span>
                    </button>
                    <button
                      type="button"
                      className="inline-flex h-12 shrink-0 items-center justify-center rounded-full px-2 text-sm font-bold text-ink-muted hover:text-primary"
                      aria-label={`Edit ${entry.label}`}
                      disabled={disabled}
                      onClick={() => startEdit(entry)}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove ${entry.label}`}
                      className="inline-flex size-7 shrink-0 items-center justify-center rounded-full text-lg leading-none text-ink-muted hover:bg-surface-sunken hover:text-danger"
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
