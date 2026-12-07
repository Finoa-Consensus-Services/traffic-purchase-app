"use client";

import { IBM_Plex_Mono, Inter } from "next/font/google";
import { useEffect } from "react";
import { statusPrimaryClass, statusTextLinkClass } from "@/components/site/status-styles";
import { errorDigest } from "@/lib/error-digest";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-inter",
});

const plex = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["500"],
  variable: "--font-ibm-plex-mono",
});

export default function GlobalError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  const digest = errorDigest(error);

  return (
    <html lang="en-GB" className={`${inter.variable} ${plex.variable}`}>
      <body className="font-sans">
        <title>This page could not load · Validator Traffic</title>
        <main id="main" className="mx-auto grid w-[min(40rem,calc(100%-2rem))] gap-6 py-12">
          <h1 className="text-[clamp(2.2rem,4vw,3.2rem)] leading-tight font-bold tracking-tight text-primary">
            This page could not load
          </h1>
          {digest ? (
            <p className="font-mono text-xs text-ink-muted">Reference {digest}</p>
          ) : null}
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className={statusPrimaryClass} onClick={() => retry()}>
              Try again
            </button>
            <a href="/" className={statusTextLinkClass}>
              Home
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
