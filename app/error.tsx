"use client";

import Link from "next/link";
import { useEffect } from "react";
import { StatusPage } from "@/components/site/StatusPage";
import { statusPrimaryClass, statusTextLinkClass } from "@/components/site/status-styles";
import { errorDigest } from "@/lib/error-digest";

export default function Error({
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
    <StatusPage
      title="This page could not load"
      actions={
        <>
          <button type="button" className={statusPrimaryClass} onClick={() => retry()}>
            Try again
          </button>
          <Link href="/" className={statusTextLinkClass}>
            Home
          </Link>
        </>
      }
    >
      {digest ? <p className="font-mono text-xs text-ink-muted">Reference {digest}</p> : null}
    </StatusPage>
  );
}
