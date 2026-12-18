export type LegalBlock =
  | { type: "p"; text: string }
  | { type: "ul"; items: { lead?: string; text: string }[] };

export type LegalSection = {
  heading: string;
  blocks: LegalBlock[];
};

export type BilingualLegalDocument = {
  pageTitleDe: string;
  pageTitleEn: string;
  bindingLabelDe: string;
  bindingLabelEn: string;
  draftNoteDe: string;
  draftNoteEn: string;
  introDe?: string;
  introEn?: string;
  sectionsDe: LegalSection[];
  sectionsEn: LegalSection[];
};

export type ImprintContent = {
  pageTitleDe: string;
  pageTitleEn: string;
  draftNoteDe: string;
  draftNoteEn: string;
  linesDe: string[];
  linesEn: string[];
};

export type TestnetTermsNotice = {
  pageTitleDe: string;
  pageTitleEn: string;
  draftNoteDe: string;
  draftNoteEn: string;
  bodyDe: string;
  bodyEn: string;
};