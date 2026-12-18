"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LegalLanguageToggle,
  useLegalLanguageOptional,
} from "@/components/site/LegalLanguageProvider";

export function SiteHeader({ appHref = "/buy" }: { appHref?: string }) {
  const home = usePathname() === "/";
  const legalLanguage = useLegalLanguageOptional();
  return (
    <header
      className={
        home
          ? "absolute inset-x-0 top-[var(--banner-h,0px)] z-10"
          : "sticky top-[var(--banner-h,0px)] z-20 border-b border-white/[0.08] bg-canvas/85 backdrop-blur-xl"
      }
    >
      <div className="mx-auto flex min-h-[72px] w-[min(68rem,calc(100%-2rem))] flex-wrap items-center justify-between gap-3">
        <Link
          href="/"
          className="group inline-flex items-center gap-2.5 font-bold tracking-tight text-ink no-underline transition-colors hover:text-primary"
        >
          <svg
            className="size-5 shrink-0 transition-transform duration-200 group-hover:scale-105"
            viewBox="0 0 16 16"
            aria-hidden="true"
          >
            <rect width="16" height="16" rx="3.5" fill="#0b101b" stroke="#263449" />
            <rect x="3" y="9.5" width="2.4" height="3.5" rx="0.9" fill="#475569" />
            <rect x="6.8" y="6.5" width="2.4" height="6.5" rx="0.9" fill="#3b82f6" />
            <rect x="10.6" y="3.2" width="2.4" height="9.8" rx="0.9" fill="#60a5fa" />
          </svg>
          <span>Validator Traffic</span>
        </Link>
        <nav className="flex flex-wrap items-center gap-3 sm:gap-5" aria-label="Site">
          {legalLanguage ? (
            <LegalLanguageToggle
              language={legalLanguage.language}
              onChange={legalLanguage.setLanguage}
            />
          ) : null}
          <Link
            href="/faq"
            className="text-sm font-semibold tracking-tight text-ink-muted no-underline transition-colors hover:text-ink"
          >
            FAQ
          </Link>
          <Link
            href={appHref}
            className="inline-flex h-10 items-center rounded-full bg-accent px-5 text-sm font-semibold tracking-tight text-accent-ink no-underline btn-primary-shadow transition-all duration-150 hover:bg-accent-strong active:scale-[0.98]"
          >
            Open app
          </Link>
        </nav>
      </div>
    </header>
  );
}
