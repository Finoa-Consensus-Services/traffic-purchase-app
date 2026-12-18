import type { Metadata } from "next";
import { ImprintDocumentView } from "@/components/site/LegalDocument";
import { LegalLanguageProvider } from "@/components/site/LegalLanguageProvider";
import { SiteFrame } from "@/components/site/SiteFrame";
import { M3_IMPRINT } from "@/lib/legal/m3-legal-content";

export const metadata: Metadata = { title: "Imprint" };

export default function ImprintPage() {
  return (
    <LegalLanguageProvider>
      <SiteFrame>
        <ImprintDocumentView doc={M3_IMPRINT} />
      </SiteFrame>
    </LegalLanguageProvider>
  );
}