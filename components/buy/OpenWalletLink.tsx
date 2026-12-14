"use client";

import { safeApprovalUrl } from "@/lib/local-preview";
import { primaryButton } from "@/components/buy/button-classes";

export function OpenWalletLink({
  url,
  className = primaryButton,
}: {
  url: string | null | undefined;
  className?: string;
}) {
  const safeHref = safeApprovalUrl(url);
  if (!safeHref) return null;
  return (
    <a className={className} href={safeHref} target="_blank" rel="noreferrer">
      Open wallet
    </a>
  );
}
