import { normalizeMemberId } from "@/lib/validator/normalize-member-id";

export const VALIDATORS_COOKIE_NAME = "traffic-purchase-validators";
export const MAX_SAVED_VALIDATORS = 20;
export const MAX_VALIDATOR_LABEL_LENGTH = 40;
/** Stay under the browser's ~4 KB cookie limit, including the name and attributes. */
const MAX_VALIDATOR_COOKIE_VALUE_LENGTH = 3800;
const MAX_AGE_SECONDS = 60 * 60 * 24 * 365;

export type SavedValidator = {
  label: string;
  memberId: string;
};

/** Injectable cookie jar so the address book can be tested without a browser. */
export type ValidatorCookieStore = {
  readonly secure: boolean;
  /** Raw `document.cookie` string for the current page. */
  read(): string | null;
  /** Assign one `document.cookie` string. Return false when the write is refused. */
  write(cookie: string): boolean;
};

/** Drop a trailing party hash so the UI can show the readable validator name. */
export function validatorName(memberId: string) {
  const parts = memberId.split("::");
  const last = parts[parts.length - 1] ?? "";
  if (parts.length >= 3 && /^[0-9a-f]{16,}$/i.test(last)) {
    return parts.slice(0, -1).join("::");
  }
  return memberId;
}

function browserCookieStore(): ValidatorCookieStore | null {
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

function capLabel(label: string): string {
  const trimmed = label.trim();
  const chars = Array.from(trimmed);
  if (chars.length <= MAX_VALIDATOR_LABEL_LENGTH) return trimmed;
  return chars.slice(0, MAX_VALIDATOR_LABEL_LENGTH).join("");
}

function labelFor(label: string, memberId: string): string {
  return capLabel(label) || capLabel(validatorName(memberId)) || memberId.slice(0, MAX_VALIDATOR_LABEL_LENGTH);
}

function cookieValue(entries: readonly SavedValidator[]): string {
  return encodeURIComponent(JSON.stringify(entries));
}

function fits(entries: readonly SavedValidator[]): boolean {
  return (
    entries.length <= MAX_SAVED_VALIDATORS &&
    cookieValue(entries).length <= MAX_VALIDATOR_COOKIE_VALUE_LENGTH
  );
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

function parseSavedValidators(value: string): SavedValidator[] {
  const parsed = decodeCookieJson(value);
  if (!Array.isArray(parsed)) return [];
  const seen = new Set<string>();
  const entries: SavedValidator[] = [];
  for (const item of parsed) {
    if (typeof item !== "object" || item === null || !("memberId" in item)) continue;
    if (typeof item.memberId !== "string") continue;
    const memberId = normalizeMemberId(item.memberId);
    if (!memberId || seen.has(memberId)) continue;
    seen.add(memberId);
    const label = "label" in item && typeof item.label === "string" ? item.label : "";
    entries.push({ label: labelFor(label, memberId), memberId });
    if (entries.length >= MAX_SAVED_VALIDATORS) break;
  }
  return entries;
}

function upsert(
  current: readonly SavedValidator[],
  label: string,
  memberId: string,
): SavedValidator[] | null {
  const id = normalizeMemberId(memberId);
  if (!id) return null;
  const entry: SavedValidator = { label: labelFor(label, id), memberId: id };
  const index = current.findIndex((item) => item.memberId === id);
  if (index === -1) return [...current, entry];
  const next = current.slice();
  next[index] = entry;
  return next;
}

/** True when saving this label and id would stay within the cookie limits. */
export function savedValidatorsWouldFit(
  current: readonly SavedValidator[],
  label: string,
  memberId: string,
): boolean {
  const next = upsert(current, label, memberId);
  return next !== null && fits(next);
}

function commit(entries: readonly SavedValidator[], store: ValidatorCookieStore): boolean {
  if (!fits(entries)) return false;
  const secure = store.secure ? "; Secure" : "";
  const cookie = `${VALIDATORS_COOKIE_NAME}=${cookieValue(entries)}; Path=/; Max-Age=${MAX_AGE_SECONDS}; SameSite=Strict${secure}`;
  try {
    if (store.write(cookie) === false) return false;
  } catch {
    return false;
  }
  try {
    return JSON.stringify(readSavedValidators(store)) === JSON.stringify(entries);
  } catch {
    return false;
  }
}

export function readSavedValidators(
  store: ValidatorCookieStore | null = browserCookieStore(),
): SavedValidator[] {
  if (!store) return [];
  let jar: string | null;
  try {
    jar = store.read();
  } catch {
    return [];
  }
  if (!jar) return [];
  const value = cookieValueFromJar(jar, VALIDATORS_COOKIE_NAME);
  if (!value) return [];
  return parseSavedValidators(value);
}

export function saveValidator(
  label: string,
  memberId: string,
  store: ValidatorCookieStore | null = browserCookieStore(),
): boolean {
  if (!store) return false;
  const next = upsert(readSavedValidators(store), label, memberId);
  if (!next || !fits(next)) return false;
  return commit(next, store);
}

export function renameSavedValidator(
  memberId: string,
  label: string,
  store: ValidatorCookieStore | null = browserCookieStore(),
): boolean {
  if (!store) return false;
  const current = readSavedValidators(store);
  const id = normalizeMemberId(memberId);
  if (!id || !current.some((item) => item.memberId === id)) return false;
  const next = upsert(current, label, memberId);
  if (!next || !fits(next)) return false;
  return commit(next, store);
}

export function forgetSavedValidator(
  memberId: string,
  store: ValidatorCookieStore | null = browserCookieStore(),
): boolean {
  if (!store) return false;
  const current = readSavedValidators(store);
  const id = normalizeMemberId(memberId);
  if (!id || !current.some((item) => item.memberId === id)) return false;
  return commit(
    current.filter((item) => item.memberId !== id),
    store,
  );
}

/** Expire the address-book cookie immediately (e.g. when optional Preferences storage is revoked). */
export function clearSavedValidators(
  store: ValidatorCookieStore | null = browserCookieStore(),
): boolean {
  if (!store) return false;
  const secure = store.secure ? "; Secure" : "";
  const cookie = `${VALIDATORS_COOKIE_NAME}=; Path=/; Max-Age=0; SameSite=Strict${secure}`;
  try {
    return store.write(cookie) !== false;
  } catch {
    return false;
  }
}
