"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function SiteHeader({ appHref = "/buy" }: { appHref?: string }) {
  const home = usePathname() === "/";
  return (
    <header
      className={
        home
          ? "absolute inset-x-0 top-[var(--banner-h,0px)] z-10"
          : "sticky top-[var(--banner-h,0px)] z-20 border-b border-line bg-canvas/85 backdrop-blur-md"
      }
    >
      <div className="mx-auto flex min-h-[72px] w-[min(68rem,calc(100%-2rem))] flex-wrap items-center justify-between gap-3">
        <Link
          href="/"
          className="inline-flex items-center gap-2.5 font-bold tracking-tight text-ink no-underline transition-colors hover:text-accent"
        >
          <svg
            className="size-4 shrink-0"
            viewBox="0 0 16 16"
            aria-hidden="true"
          >
            <rect width="16" height="16" rx="3" fill="#171715" stroke="#2c2c28" />
            <rect x="2.5" y="2.5" width="4.5" height="4.5" rx="0.8" fill="#fffffc" />
            <rect x="9" y="2.5" width="4.5" height="4.5" rx="0.8" fill="#353530" />
            <rect x="2.5" y="9" width="4.5" height="4.5" rx="0.8" fill="#353530" />
            <rect x="9" y="9" width="4.5" height="4.5" rx="0.8" fill="#f1fe90" />
          </svg>
          <span>Validator Traffic</span>
        </Link>
        <nav className="flex items-center gap-4" aria-label="Site">
          <Link
            href="/faq"
            className="text-sm font-semibold tracking-tight text-ink-muted no-underline transition-colors hover:text-ink"
          >
            FAQ
          </Link>
          <Link
            href={appHref}
            className="inline-flex h-11 items-center rounded-full bg-accent px-5 text-sm font-bold tracking-tight text-accent-ink no-underline transition-colors hover:bg-accent-strong"
          >
            Open app
          </Link>
        </nav>
      </div>
    </header>
  );
}
