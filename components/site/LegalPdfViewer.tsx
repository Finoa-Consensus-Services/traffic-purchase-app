import type { LegalPdfDocument } from "@/lib/legal/documents";

export function LegalPdfViewer({ doc }: { doc: LegalPdfDocument }) {
  return (
    <main id="main" className="mx-auto w-[min(68rem,calc(100%-2rem))] py-10 sm:py-12">
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-full border border-white/[0.12] bg-surface-raised px-2.5 py-0.5 font-mono text-xs font-semibold text-ink">
              {doc.version}
            </span>
            <span className="text-xs font-medium text-ink-muted">
              Effective {doc.effectiveDate}
            </span>
          </div>
          <h1 className="m-0 text-3xl font-bold tracking-tight text-ink sm:text-4xl">
            {doc.title}
          </h1>
          <p className="mt-1.5 text-sm text-ink-muted">{doc.subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <a
            href={doc.href}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-10 items-center rounded-full bg-accent px-4 text-sm font-semibold tracking-tight text-accent-ink no-underline btn-primary-shadow transition-all duration-150 hover:bg-accent-strong active:scale-[0.98]"
          >
            Open PDF in new tab
          </a>
          <a
            href={doc.href}
            download={doc.downloadName}
            className="inline-flex h-10 items-center rounded-full border border-white/[0.14] bg-surface px-4 text-sm font-semibold tracking-tight text-ink no-underline transition-colors hover:border-white/[0.24] hover:bg-surface-raised"
          >
            Download PDF
          </a>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-white/[0.1] bg-surface shadow-2xl">
        <iframe
          src={doc.href}
          title={`${doc.title} ${doc.version} (PDF)`}
          className="block h-[78vh] min-h-[540px] w-full border-0 bg-white"
        />
      </div>

      <p className="mt-3 text-xs text-ink-muted">
        If the PDF does not appear above,{" "}
        <a
          href={doc.href}
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary underline underline-offset-4 hover:text-ink"
        >
          open it in a new tab
        </a>{" "}
        or{" "}
        <a
          href={doc.href}
          download={doc.downloadName}
          className="text-primary underline underline-offset-4 hover:text-ink"
        >
          download it
        </a>
        .
      </p>
    </main>
  );
}
