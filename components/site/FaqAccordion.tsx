"use client";

import { useState } from "react";

type FaqItem = { question: string; answer: string };

type FaqAccordionProps = {
  items: readonly FaqItem[];
};

export const FaqAccordion = ({ items }: FaqAccordionProps) => {
  const [openIndex, setOpenIndex] = useState(0);

  const handleSummaryClick = (index: number) => {
    setOpenIndex((current) => (current === index ? -1 : index));
  };

  return (
    <section
      className="mt-8 overflow-hidden rounded-xl border border-white/10 bg-surface panel-shadow"
      aria-label="Questions"
    >
      {items.map((item, index) => {
        const isOpen = openIndex === index;
        return (
          <details
            key={item.question}
            open={isOpen}
            className={index > 0 ? "border-t border-line" : undefined}
          >
            <summary
              className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 px-6 py-4 text-base font-bold tracking-tight text-ink transition-colors hover:bg-surface-elevated/60 hover:text-accent [&::-webkit-details-marker]:hidden"
              aria-expanded={isOpen}
              onClick={(event) => {
                event.preventDefault();
                handleSummaryClick(index);
              }}
            >
              <span>{item.question}</span>
              <span
                aria-hidden="true"
                className={`inline-flex size-6 shrink-0 items-center justify-center rounded-full border font-mono text-sm leading-none transition-transform duration-150 ${
                  isOpen
                    ? "rotate-45 border-accent/40 bg-accent-soft text-accent"
                    : "border-white/15 text-ink-muted"
                }`}
              >
                +
              </span>
            </summary>
            <p className="px-6 pb-5 text-sm leading-relaxed text-ink-muted">{item.answer}</p>
          </details>
        );
      })}
    </section>
  );
};
