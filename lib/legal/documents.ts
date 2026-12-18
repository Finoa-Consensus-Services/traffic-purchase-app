export interface LegalPdfDocument {
  title: string;
  subtitle: string;
  version: string;
  effectiveDate: string;
  href: string;
  downloadName: string;
}

export const TERMS_PDF_DOCUMENT: LegalPdfDocument = {
  title: "Terms of Use",
  subtitle: "Nutzungsbedingungen / Terms of Use (German text is binding)",
  version: "v1.0",
  effectiveDate: "17 December 2026",
  href: "/documents/Validator-Traffic_Terms-of-Use_v1.0.pdf",
  downloadName: "Validator-Traffic_Terms-of-Use_v1.0.pdf",
};

export const PRIVACY_PDF_DOCUMENT: LegalPdfDocument = {
  title: "Privacy Notice",
  subtitle: "Datenschutzhinweise / Privacy Notice (German text is binding)",
  version: "v1.0",
  effectiveDate: "17 December 2026",
  href: "/documents/Validator-Traffic_Privacy-Notice_v1.0.pdf",
  downloadName: "Validator-Traffic_Privacy-Notice_v1.0.pdf",
};
