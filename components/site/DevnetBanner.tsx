"use client";

import { useLayoutEffect, useRef } from "react";
import type { TestBannerNetwork } from "@/lib/devnet-banner";

const BANNER_COPY: Record<TestBannerNetwork, string> = {
  devnet: "Devnet: testing only. Connect a Devnet wallet. Purchases here have no value.",
  testnet: "TestNet: testing only. Connect a TestNet wallet. Purchases here have no value.",
};

export const DevnetBanner = ({ network = "devnet" }: { network?: TestBannerNetwork }) => {
  const bannerRef = useRef<HTMLParagraphElement>(null);

  useLayoutEffect(() => {
    const banner = bannerRef.current;
    if (!banner) return;

    const applyHeight = () => {
      document.documentElement.style.setProperty("--banner-h", `${banner.offsetHeight}px`);
    };

    applyHeight();
    const observer = new ResizeObserver(applyHeight);
    observer.observe(banner);
    return () => {
      observer.disconnect();
      document.documentElement.style.removeProperty("--banner-h");
    };
  }, []);

  return (
    <p
      ref={bannerRef}
      className="sticky top-0 z-50 flex min-h-11 items-center justify-center gap-2.5 border-b border-warning/20 bg-[#0b0f18]/95 px-4 py-2 text-center text-sm leading-snug font-medium text-amber-200/95 backdrop-blur-md"
      role="note"
    >
      <span className="status-breathe size-2 shrink-0 rounded-full bg-warning shadow-[0_0_8px_rgb(251_191_36/0.6)]" aria-hidden="true" />
      <span>{BANNER_COPY[network]}</span>
    </p>
  );
};
