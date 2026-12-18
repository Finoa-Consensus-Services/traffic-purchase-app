"use client";

import type { ReactNode } from "react";
import type {
  BilingualLegalDocument,
  ImprintContent,
  LegalBlock,
  LegalSection,
  TestnetTermsNotice,
} from "@/lib/legal/legal-types";
import { useLegalLanguage } from "@/components/site/LegalLanguageProvider";

function LegalBlocks({ blocks }: { blocks: LegalBlock[] }) {
  return (
    <>
      {blocks.map((block, index) =>
        block.type === "p" ? (
          <p key={index}>{block.text}</p>
        ) : (
          <ul key={index} className="grid list-disc gap-2 pl-5">
            {block.items.map((item, itemIndex) => (
              <li key={itemIndex}>
                {item.lead ? <span className="font-semibold text-ink">{item.lead}: </span> : null}
                {item.text}
              </li>
            ))}
          </ul>
        ),
      )}
    </>
  );
}

function LegalSections({ sections }: { sections: LegalSection[] }) {
  return (
    <div className="grid gap-6">
      {sections.map((section) => (
        <section key={section.heading} className="grid gap-3">
          <h2 className="text-base font-bold tracking-tight text-primary">{section.heading}</h2>
          <div className="grid gap-3">
            <LegalBlocks blocks={section.blocks} />
          </div>
        </section>
      ))}
    </div>
  );
}

function legalPageTitle(
  language: "de" | "en",
  titles: { de: string; en: string },
): string {
  return language === "de" ? titles.de : titles.en;
}

function LegalShell({
  titleDe,
  titleEn,
  draftNoteDe,
  draftNoteEn,
  children,
}: {
  titleDe: string;
  titleEn: string;
  draftNoteDe: string;
  draftNoteEn: string;
  children: ReactNode;
}) {
  const { language } = useLegalLanguage();
  const title = legalPageTitle(language, { de: titleDe, en: titleEn });
  const draftNote = language === "de" ? draftNoteDe : draftNoteEn;
  return (
    <main
      id="main"
      className="hero-rise mx-auto grid w-[min(44rem,calc(100%-2rem))] gap-6 py-12 md:py-16"
    >
      <div>
        <p className="font-mono text-xs font-semibold tracking-[0.16em] text-accent-light uppercase">
          Legal
        </p>
        <h1 className="mt-3 text-[clamp(2.2rem,4vw,3.2rem)] leading-tight font-bold tracking-tight text-primary">
          {title}
        </h1>
        <p className="mt-3 text-sm text-ink-muted">{draftNote}</p>
      </div>
      <div className="grid gap-8 rounded-xl border border-white/[0.09] bg-surface p-6 text-sm leading-relaxed text-ink-muted panel-shadow md:p-8">
        {children}
      </div>
    </main>
  );
}

export function BilingualLegalDocumentView({ doc }: { doc: BilingualLegalDocument }) {
  const { language } = useLegalLanguage();
  const heading = language === "de" ? doc.bindingLabelDe : doc.bindingLabelEn;
  const intro = language === "de" ? doc.introDe : doc.introEn;
  const sections = language === "de" ? doc.sectionsDe : doc.sectionsEn;

  return (
    <LegalShell
      titleDe={doc.pageTitleDe}
      titleEn={doc.pageTitleEn}
      draftNoteDe={doc.draftNoteDe}
      draftNoteEn={doc.draftNoteEn}
    >
      <div className="grid gap-4">
        <h2 className="text-lg font-bold tracking-tight text-primary">{heading}</h2>
        {language === "en" ? (
          <p className="text-ink-muted">The German text is binding. The English text is a translation.</p>
        ) : null}
        {intro ? <p>{intro}</p> : null}
        <LegalSections sections={sections} />
      </div>
    </LegalShell>
  );
}

export function ImprintDocumentView({ doc }: { doc: ImprintContent }) {
  const { language } = useLegalLanguage();
  const heading = language === "de" ? "Impressum" : "Imprint";
  const lines = language === "de" ? doc.linesDe : doc.linesEn;

  return (
    <LegalShell
      titleDe={doc.pageTitleDe}
      titleEn={doc.pageTitleEn}
      draftNoteDe={doc.draftNoteDe}
      draftNoteEn={doc.draftNoteEn}
    >
      <section className="grid gap-3">
        <h2 className="text-base font-bold tracking-tight text-primary">{heading}</h2>
        <div className="grid gap-2">
          {lines.map((line, index) => (
            <p
              key={`${language}-${index}`}
              className={line === "Finoa Consensus Services GmbH" ? "font-semibold text-ink" : undefined}
            >
              {line}
            </p>
          ))}
        </div>
      </section>
    </LegalShell>
  );
}

export function TestnetTermsNoticeView({ doc }: { doc: TestnetTermsNotice }) {
  const { language } = useLegalLanguage();
  const heading = language === "de" ? "TestNet-Hinweis" : "TestNet notice";
  const body = language === "de" ? doc.bodyDe : doc.bodyEn;

  return (
    <LegalShell
      titleDe={doc.pageTitleDe}
      titleEn={doc.pageTitleEn}
      draftNoteDe={doc.draftNoteDe}
      draftNoteEn={doc.draftNoteEn}
    >
      <section className="grid gap-2">
        <h2 className="text-base font-bold tracking-tight text-primary">{heading}</h2>
        <p>{body}</p>
      </section>
    </LegalShell>
  );
}