"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

export type LegalLanguage = "de" | "en";

type LegalLanguageContextValue = {
  language: LegalLanguage;
  setLanguage: (next: LegalLanguage) => void;
};

const LegalLanguageContext = createContext<LegalLanguageContextValue | null>(null);

export function LegalLanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState<LegalLanguage>("de");
  const value = useMemo(() => ({ language, setLanguage }), [language]);
  return <LegalLanguageContext.Provider value={value}>{children}</LegalLanguageContext.Provider>;
}

export function useLegalLanguage(): LegalLanguageContextValue {
  const value = useContext(LegalLanguageContext);
  if (!value) {
    throw new Error("useLegalLanguage requires LegalLanguageProvider");
  }
  return value;
}

export function useLegalLanguageOptional(): LegalLanguageContextValue | null {
  return useContext(LegalLanguageContext);
}

export function LegalLanguageToggle({
  language,
  onChange,
}: {
  language: LegalLanguage;
  onChange: (next: LegalLanguage) => void;
}) {
  const tabClass = (active: boolean) =>
    `inline-flex h-9 cursor-pointer items-center justify-center rounded-full px-4 text-sm font-semibold tracking-tight transition-colors duration-150 ${
      active
        ? "bg-accent text-accent-ink btn-primary-shadow"
        : "text-ink-muted hover:text-ink"
    }`;

  return (
    <div
      role="tablist"
      aria-label="Language"
      className="inline-flex rounded-full border border-white/12 bg-surface-sunken p-1"
    >
      <button
        type="button"
        role="tab"
        aria-selected={language === "de"}
        className={tabClass(language === "de")}
        onClick={() => onChange("de")}
      >
        Deutsch
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={language === "en"}
        className={tabClass(language === "en")}
        onClick={() => onChange("en")}
      >
        English
      </button>
    </div>
  );
}