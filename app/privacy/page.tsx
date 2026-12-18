import type { Metadata } from "next";
import { LegalPdfViewer } from "@/components/site/LegalPdfViewer";
import { SiteFrame } from "@/components/site/SiteFrame";
import { PRIVACY_PDF_DOCUMENT } from "@/lib/legal/documents";

export const metadata: Metadata = { title: "Privacy" };

export default function PrivacyPage() {
  return (
    <SiteFrame>
      <LegalPdfViewer doc={PRIVACY_PDF_DOCUMENT} />
    </SiteFrame>
  );
}
