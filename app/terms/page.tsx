import type { Metadata } from "next";
import { SiteFrame } from "@/components/site/SiteFrame";
import { TERMS, type TermsCopy } from "@/lib/legal/terms";

export const metadata: Metadata = { title: "Terms" };

function TermsArticle({ copy, lang }: { copy: TermsCopy; lang: "de" | "en" }) {
  return (
    <article lang={lang} className="grid gap-5">
      <h2 className="text-[clamp(1.6rem,3vw,2.2rem)] leading-tight font-bold tracking-tight text-primary">
        {copy.title}
      </h2>
      <p className="text-sm text-ink-muted">{copy.draft}</p>
      <p>{copy.binding}</p>
      <p>{copy.apply}</p>
      {copy.sections.map((section, index) => (
        <section key={section.heading} className="grid gap-3" aria-labelledby={`${lang}-section-${index + 1}`}>
          <h3 id={`${lang}-section-${index + 1}`} className="text-lg font-bold tracking-tight text-primary">
            {section.heading}
          </h3>
          {section.paragraphs.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </section>
      ))}
    </article>
  );
}

export default function TermsPage() {
  const [german, english] = TERMS;
  return (
    <SiteFrame>
      <main id="main" className="mx-auto grid w-[min(40rem,calc(100%-2rem))] gap-10 py-12 text-ink">
        <div className="grid gap-4">
          <h1 className="text-[clamp(2.2rem,4vw,3.2rem)] leading-tight font-bold tracking-tight text-primary">
            Terms
          </h1>
          <p>{english.example}</p>
          <p lang="de">{german.example}</p>
        </div>
        <TermsArticle copy={german} lang="de" />
        <TermsArticle copy={english} lang="en" />
      </main>
    </SiteFrame>
  );
}
