export const COOKIE_CONSENT_COOKIE_NAME = "traffic-purchase-consent";
export const COOKIE_CONSENT_VERSION = 1;
export const COOKIE_CONSENT_EVENT = "traffic-purchase:cookie-consent-change";
const MAX_AGE_SECONDS = 60 * 60 * 24 * 365;

export type CookieConsentRecord = {
  version: number;
  necessary: true;
  preferences: boolean;
  updatedAt: string;
};

/** Injectable cookie jar so consent logic can be tested without a browser. */
export type ConsentCookieStore = {
  readonly secure: boolean;
  read(): string | null;
  write(cookie: string): boolean;
};

function browserConsentStore(): ConsentCookieStore | null {
  if (typeof document === "undefined") return null;
  return {
    get secure() {
      try {
        return globalThis.location?.protocol === "https:";
      } catch {
        return false;
      }
    },
    read() {
      return document.cookie;
    },
    write(cookie) {
      document.cookie = cookie;
      return true;
    },
  };
}

function cookieValueFromJar(jar: string, name: string): string | null {
  for (const part of jar.split(";")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    if (trimmed.slice(0, eq) !== name) continue;
    return trimmed.slice(eq + 1);
  }
  return null;
}

function decodeCookieJson(value: string): unknown {
  const candidates = [value];
  try {
    const decoded = decodeURIComponent(value);
    if (decoded !== value) candidates.unshift(decoded);
  } catch {
    // Keep the raw value when it is not percent-encoded.
  }
  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate);
    } catch {
      // Try the next spelling.
    }
  }
  return null;
}

function parseConsentRecord(value: string): CookieConsentRecord | null {
  const parsed = decodeCookieJson(value);
  if (typeof parsed !== "object" || parsed === null) return null;
  const candidate = parsed as Record<string, unknown>;
  if (candidate.version !== COOKIE_CONSENT_VERSION) return null;
  if (candidate.necessary !== true) return null;
  if (typeof candidate.preferences !== "boolean") return null;
  if (typeof candidate.updatedAt !== "string" || !Number.isFinite(Date.parse(candidate.updatedAt))) {
    return null;
  }
  return {
    version: COOKIE_CONSENT_VERSION,
    necessary: true,
    preferences: candidate.preferences,
    updatedAt: candidate.updatedAt,
  };
}

export function readCookieConsent(
  store: ConsentCookieStore | null = browserConsentStore(),
): CookieConsentRecord | null {
  if (!store) return null;
  let jar: string | null;
  try {
    jar = store.read();
  } catch {
    return null;
  }
  if (!jar) return null;
  const value = cookieValueFromJar(jar, COOKIE_CONSENT_COOKIE_NAME);
  if (!value) return null;
  return parseConsentRecord(value);
}

export function hasPreferencesConsent(
  store: ConsentCookieStore | null = browserConsentStore(),
): boolean {
  return readCookieConsent(store)?.preferences === true;
}

export function writeCookieConsent(
  preferences: boolean,
  store: ConsentCookieStore | null = browserConsentStore(),
  now: Date = new Date(),
): CookieConsentRecord | null {
  if (!store) return null;
  const record: CookieConsentRecord = {
    version: COOKIE_CONSENT_VERSION,
    necessary: true,
    preferences,
    updatedAt: now.toISOString(),
  };
  const secure = store.secure ? "; Secure" : "";
  const cookie = `${COOKIE_CONSENT_COOKIE_NAME}=${encodeURIComponent(JSON.stringify(record))}; Path=/; Max-Age=${MAX_AGE_SECONDS}; SameSite=Strict${secure}`;
  try {
    if (store.write(cookie) === false) return null;
  } catch {
    return null;
  }
  const verified = readCookieConsent(store);
  if (!verified || verified.preferences !== preferences) return null;
  if (typeof window !== "undefined") {
    try {
      window.dispatchEvent(new CustomEvent(COOKIE_CONSENT_EVENT, { detail: verified }));
    } catch {
      // Ignore event dispatch failures in constrained environments.
    }
  }
  return verified;
}
