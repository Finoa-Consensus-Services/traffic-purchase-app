"use client";

import { useState } from "react";

type FaqItem = { question: string; answer: string };

type FaqAccordionProps = {
  items: readonly FaqItem[];
};

export const FaqAccordion = ({ items }: FaqAccordionProps) => {
  const [openIndex, setOpenIndex] = useState(0);

  const toggleIndex = (index: number) => {
    setOpenIndex((current) => (current === index ? -1 : index));
  };

  return (
    <section
      className="mt-8 overflow-hidden rounded-xl border border-white/[0.09] bg-surface panel-shadow"
      aria-label="Questions"
    >
      {items.map((item, index) => {
        const isOpen = openIndex === index;
        const panelId = `faq-panel-${index}`;
        return (
          <div
            key={item.question}
            className={index > 0 ? "border-t border-white/[0.07]" : undefined}
          >
            <button
              type="button"
              className="flex min-h-14 w-full cursor-pointer items-center justify-between gap-4 px-6 py-4 text-left text-base font-semibold tracking-tight text-ink transition-colors duration-150 hover:bg-surface-elevated/55 hover:text-primary"
              aria-expanded={isOpen}
              aria-controls={panelId}
              onClick={() => toggleIndex(index)}
            >
              <span>{item.question}</span>
              <span
                aria-hidden="true"
                className={`inline-flex size-7 shrink-0 items-center justify-center rounded-full border font-mono text-sm leading-none transition-all duration-200 ${
                  isOpen
                    ? "rotate-45 border-accent/45 bg-accent-soft text-accent-light"
                    : "border-white/12 bg-surface-sunken text-ink-muted"
                }`}
              >
                +
              </span>
            </button>
            <div
              id={panelId}
              role="region"
              className={`grid transition-[grid-template-rows,opacity] duration-250 ease-out ${
                isOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
              }`}
            >
              <div className="overflow-hidden">
                <p className="px-6 pt-0.5 pb-5 text-sm leading-relaxed text-ink-muted">
                  {item.answer}
                </p>
              </div>
            </div>
          </div>
        );
      })}
    </section>
  );
};
