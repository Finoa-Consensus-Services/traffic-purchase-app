import type { Metadata } from "next";
import { headers } from "next/headers";
import { connection } from "next/server";
import { TestnetTermsNoticeView } from "@/components/site/LegalDocument";
import { LegalLanguageProvider } from "@/components/site/LegalLanguageProvider";
import { LegalPdfViewer } from "@/components/site/LegalPdfViewer";
import { SiteFrame } from "@/components/site/SiteFrame";
import { TERMS_PDF_DOCUMENT } from "@/lib/legal/documents";
import { M3_TESTNET_TERMS_NOTICE } from "@/lib/legal/m3-legal-content";
import { testnetTermsOnly } from "@/lib/legal/staging-instance";

export const metadata: Metadata = { title: "Terms" };

export default async function TermsPage() {
  await connection();
  const h = await headers();
  const requestHost = h.get("x-forwarded-host") ?? h.get("host");
  const staging = testnetTermsOnly(
    {
      APP_NETWORK: process.env["APP_NETWORK"],
      NEXT_PUBLIC_APP_ORIGIN: process.env["NEXT_PUBLIC_APP_ORIGIN"],
    },
    requestHost,
  );
  if (staging) {
    return (
      <LegalLanguageProvider>
        <SiteFrame>
          <TestnetTermsNoticeView doc={M3_TESTNET_TERMS_NOTICE} />
        </SiteFrame>
      </LegalLanguageProvider>
    );
  }
  return (
    <SiteFrame>
      <LegalPdfViewer doc={TERMS_PDF_DOCUMENT} />
    </SiteFrame>
  );
}
