"use client";

import Link from "next/link";
import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  COOKIE_CONSENT_EVENT,
  readCookieConsent,
  writeCookieConsent,
  type CookieConsentRecord,
} from "@/lib/cookie-consent";
import { clearSavedWallets } from "@/lib/dapp/saved-wallets";
import { clearSavedValidators } from "@/lib/validator/address-book";

type CookieConsentContextValue = {
  /** `undefined` during initial hydration, `null` when undecided, or the stored record. */
  consent: CookieConsentRecord | null | undefined;
  preferencesAllowed: boolean;
  openSettings: () => void;
};

const CookieConsentContext = createContext<CookieConsentContextValue | null>(null);

const consentActionButton =
  "inline-flex h-10 w-full cursor-pointer items-center justify-center rounded-full border border-white/15 bg-surface-elevated px-4 text-sm font-semibold tracking-tight text-ink transition-colors duration-150 hover:border-accent-light/60 hover:bg-[#1e293b] active:scale-[0.99]";

export function useCookieConsent(): CookieConsentContextValue {
  const ctx = useContext(CookieConsentContext);
  if (!ctx) {
    return {
      consent: undefined,
      preferencesAllowed: false,
      openSettings: () => {},
    };
  }
  return ctx;
}

let cachedConsentRaw: string | null | undefined = undefined;
let cachedConsentValue: CookieConsentRecord | null = null;

function subscribeConsent(onStoreChange: () => void) {
  window.addEventListener(COOKIE_CONSENT_EVENT, onStoreChange);
  return () => window.removeEventListener(COOKIE_CONSENT_EVENT, onStoreChange);
}

function getConsentSnapshot(): CookieConsentRecord | null {
  const raw = typeof document === "undefined" ? null : document.cookie;
  if (raw !== cachedConsentRaw) {
    cachedConsentRaw = raw;
    cachedConsentValue = readCookieConsent();
  }
  return cachedConsentValue;
}

function getConsentServerSnapshot(): undefined {
  return undefined;
}

export function CookieConsentProvider({ children }: { children: ReactNode }) {
  const storedConsent = useSyncExternalStore(
    subscribeConsent,
    getConsentSnapshot,
    getConsentServerSnapshot,
  );
  const [fallbackConsent, setFallbackConsent] = useState<CookieConsentRecord | null>(null);
  const consent = storedConsent ?? fallbackConsent ?? storedConsent;
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [draftPreferences, setDraftPreferences] = useState(false);

  const commitConsent = useCallback((preferences: boolean) => {
    if (!preferences) {
      clearSavedValidators();
      clearSavedWallets();
    }
    const saved = writeCookieConsent(preferences);
    if (!saved) {
      setFallbackConsent({
        version: 1,
        necessary: true,
        preferences,
        updatedAt: new Date().toISOString(),
      });
    } else {
      setFallbackConsent(null);
    }
    setSettingsOpen(false);
  }, []);

  const openSettings = useCallback(() => {
    setDraftPreferences(consent?.preferences === true);
    setSettingsOpen(true);
  }, [consent]);

  const closeSettings = useCallback(() => {
    setSettingsOpen(false);
  }, []);

  const value = useMemo<CookieConsentContextValue>(
    () => ({
      consent,
      preferencesAllowed: consent?.preferences === true,
      openSettings,
    }),
    [consent, openSettings],
  );

  return (
    <CookieConsentContext.Provider value={value}>
      {children}
      {consent === null && !settingsOpen ? (
        <CookieConsentBanner
          onEssentialOnly={() => commitConsent(false)}
          onAcceptAll={() => commitConsent(true)}
          onCustomize={openSettings}
        />
      ) : null}
      <CookieSettingsDialog
        open={settingsOpen}
        draftPreferences={draftPreferences}
        onDraftPreferencesChange={setDraftPreferences}
        onClose={closeSettings}
        onEssentialOnly={() => commitConsent(false)}
        onSavePreferences={() => commitConsent(draftPreferences)}
        onAcceptAll={() => commitConsent(true)}
      />
    </CookieConsentContext.Provider>
  );
}

function CookieConsentBanner({
  onEssentialOnly,
  onAcceptAll,
  onCustomize,
}: {
  onEssentialOnly: () => void;
  onAcceptAll: () => void;
  onCustomize: () => void;
}) {
  return (
    <section
      aria-label="Cookie and storage preferences"
      className="popover-in fixed right-4 bottom-4 left-4 z-40 rounded-xl border border-white/[0.14] bg-surface/95 p-5 panel-shadow backdrop-blur-md sm:left-auto sm:w-[27rem]"
    >
      <div className="grid gap-3">
        <div className="grid gap-1.5">
          <h2 className="text-sm font-bold tracking-tight text-primary">
            Cookies &amp; browser storage
          </h2>
          <p className="text-xs leading-relaxed text-ink-muted">
            We use strictly necessary storage to run the service you asked for: your in-progress
            session, a guard while a wallet response is pending, and your wallet connection state.
            Optional preferences storage saves your validator address book and custom wallet URLs
            across visits. No analytics, tracking, or advertising cookies are used.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            className={consentActionButton}
            onClick={onEssentialOnly}
          >
            Essential only
          </button>
          <button
            type="button"
            className={consentActionButton}
            onClick={onAcceptAll}
          >
            Accept all
          </button>
        </div>
        <div className="flex items-center justify-between gap-3 pt-0.5 text-xs">
          <button
            type="button"
            className="cursor-pointer font-semibold text-accent-light transition-colors hover:text-ink hover:underline"
            onClick={onCustomize}
          >
            Customize settings
          </button>
          <div className="flex items-center gap-3 text-ink-muted">
            <Link
              href="/privacy"
              className="text-ink-muted no-underline transition-colors hover:text-accent-light hover:underline"
            >
              Privacy
            </Link>
            <Link
              href="/imprint"
              className="text-ink-muted no-underline transition-colors hover:text-accent-light hover:underline"
            >
              Imprint
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

function CookieSettingsDialog({
  open,
  draftPreferences,
  onDraftPreferencesChange,
  onClose,
  onEssentialOnly,
  onSavePreferences,
  onAcceptAll,
}: {
  open: boolean;
  draftPreferences: boolean;
  onDraftPreferencesChange: (next: boolean) => void;
  onClose: () => void;
  onEssentialOnly: () => void;
  onSavePreferences: () => void;
  onAcceptAll: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      className="vt-dialog"
      aria-labelledby="cookie-settings-title"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === dialogRef.current) onClose();
      }}
    >
      <div className="grid gap-4">
        <div className="flex items-start justify-between gap-3">
          <div className="grid gap-1">
            <h2 id="cookie-settings-title" className="text-lg font-bold tracking-tight text-primary">
              Cookie &amp; storage settings
            </h2>
            <p className="text-xs leading-relaxed text-ink-muted">
              No analytics, tracking, or advertising cookies are used, and all fonts are self-hosted.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close cookie settings"
            className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-lg leading-none text-ink-muted transition-colors hover:bg-surface-elevated hover:text-ink"
            onClick={onClose}
          >
            <span aria-hidden="true">×</span>
          </button>
        </div>

        <div className="grid gap-3">
          <div className="grid gap-2 rounded-lg border border-white/[0.08] bg-surface-sunken p-4">
            <div className="flex items-center justify-between gap-3">
              <label
                htmlFor="cookie-cat-necessary"
                className="flex items-center gap-2.5 text-sm font-semibold text-primary"
              >
                <input
                  id="cookie-cat-necessary"
                  type="checkbox"
                  checked
                  disabled
                  aria-describedby="cookie-cat-necessary-desc"
                  className="size-4 accent-accent"
                />
                <span>Strictly necessary</span>
              </label>
              <span className="rounded-full bg-success-soft px-2.5 py-0.5 font-mono text-[11px] font-semibold text-success">
                Always active
              </span>
            </div>
            <p id="cookie-cat-necessary-desc" className="text-xs leading-relaxed text-ink-muted">
              Technically required (§ 25(2) No. 2 TDDDG) to provide the service you request:
              session draft for your current workflow, a status guard while a wallet response is
              pending, active wallet connection state, and this consent preference.
            </p>
          </div>

          <div className="grid gap-2 rounded-lg border border-white/[0.08] bg-surface-sunken p-4">
            <div className="flex items-center justify-between gap-3">
              <label
                htmlFor="cookie-cat-preferences"
                className="flex cursor-pointer items-center gap-2.5 text-sm font-semibold text-primary"
              >
                <input
                  id="cookie-cat-preferences"
                  type="checkbox"
                  checked={draftPreferences}
                  aria-describedby="cookie-cat-preferences-desc"
                  className="size-4 cursor-pointer accent-accent"
                  onChange={(event) => onDraftPreferencesChange(event.target.checked)}
                />
                <span>Preferences</span>
              </label>
              <span className="rounded-full border border-white/12 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-ink-muted">
                Optional
              </span>
            </div>
            <p id="cookie-cat-preferences-desc" className="text-xs leading-relaxed text-ink-muted">
              Optional convenience storage (§ 25(1) TDDDG, Art. 6(1)(a) GDPR): saves your
              validator address book in a first-party cookie (up to 1 year) and remembers custom
              wallet URLs in local browser storage. Turning this off removes any saved entries.
            </p>
          </div>
        </div>

        <div className="grid gap-2 pt-1">
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              className={consentActionButton}
              onClick={onEssentialOnly}
            >
              Essential only
            </button>
            <button
              type="button"
              className={consentActionButton}
              onClick={onAcceptAll}
            >
              Accept all
            </button>
          </div>
          <button
            type="button"
            className={consentActionButton}
            onClick={onSavePreferences}
          >
            Save preferences
          </button>
        </div>

        <div className="flex items-center justify-end gap-4 text-xs text-ink-muted">
          <Link
            href="/privacy"
            className="text-ink-muted no-underline transition-colors hover:text-accent-light hover:underline"
            onClick={onClose}
          >
            Privacy
          </Link>
          <Link
            href="/imprint"
            className="text-ink-muted no-underline transition-colors hover:text-accent-light hover:underline"
            onClick={onClose}
          >
            Imprint
          </Link>
        </div>
      </div>
    </dialog>
  );
}

export function CookieSettingsButton() {
  const { openSettings } = useCookieConsent();
  return (
    <button
      type="button"
      onClick={openSettings}
      className="cursor-pointer text-ink-muted no-underline transition-colors hover:text-accent-light hover:underline"
    >
      Cookie settings
    </button>
  );
}
