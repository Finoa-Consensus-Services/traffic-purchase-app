import type { Metadata } from "next";
import Link from "next/link";
import { StatusPage } from "@/components/site/StatusPage";
import { statusPrimaryClass, statusTextLinkClass } from "@/components/site/status-styles";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <StatusPage
      code="404"
      title="Page not found"
      actions={
        <>
          <Link href="/" className={statusTextLinkClass}>
            Home
          </Link>
          <Link href="/buy" className={statusPrimaryClass}>
            Open app
          </Link>
        </>
      }
    >
      <p>That address is not part of Validator Traffic.</p>
    </StatusPage>
  );
}
