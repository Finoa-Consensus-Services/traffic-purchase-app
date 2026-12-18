/**
 * EU comprehensive sanctions geo-block enforced via Cloudflare's CF-IPCountry
 * header (defense-in-depth alongside Cloudflare edge WAF rules).
 *
 * Covered territories (ISO 3166-1 alpha-2):
 * - RU: Russia (EU Regs 833/2014 & 269/2014; also covers Crimea and occupied Ukrainian areas technically)
 * - BY: Belarus (EU Reg 765/2006)
 * - KP: North Korea (EU Reg 2017/1509)
 * - IR: Iran (EU Reg 267/2012)
 * - SY: Syria (EU Reg 36/2012)
 * Legal basis: EU sanctions regulations and § 18 AWG.
 *
 * Cuba (CU) is deliberately NOT blocked: complying with the US Cuba embargo is
 * prohibited for an EU company under the EU Blocking Statute (Regulation (EC) 2271/96, Art. 5).
 */
export const SANCTIONED_COUNTRY_CODES = new Set([
  "RU",
  "BY",
  "KP",
  "IR",
  "SY",
] as const);

export type SanctionedCountryCode =
  typeof SANCTIONED_COUNTRY_CODES extends Set<infer T> ? T : never;

export type SanctionsDecision =
  | { blocked: true; country: SanctionedCountryCode }
  | { blocked: false };

export function normalizeCountryCode(value: string | null | undefined): string | null {
  const code = value?.split(",")[0]?.trim().toUpperCase() ?? "";
  if (!/^[A-Z]{2}$/.test(code)) return null;
  // Cloudflare uses XX for unknown and T1 for Tor exit nodes.
  if (code === "XX") return null;
  return code;
}

export function isSanctionedCountry(value: string | null | undefined): boolean {
  const code = normalizeCountryCode(value);
  if (!code) return false;
  return SANCTIONED_COUNTRY_CODES.has(code as SanctionedCountryCode);
}

export function sanctionsDecision(headers: {
  get(name: string): string | null;
}): SanctionsDecision {
  const code = normalizeCountryCode(headers.get("cf-ipcountry"));
  if (code && SANCTIONED_COUNTRY_CODES.has(code as SanctionedCountryCode)) {
    return { blocked: true, country: code as SanctionedCountryCode };
  }
  return { blocked: false };
}

export const SANCTIONS_BLOCK_MESSAGE =
  "Access to Validator Traffic is not available from your location under EU sanctions regulations and the German Foreign Trade and Payments Act (Außenwirtschaftsgesetz).";

export const SANCTIONS_BLOCK_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Unavailable for legal reasons · Validator Traffic</title>
  <style>
    body {
      margin: 0;
      min-height: 100vh;
      display: grid;
      place-items: center;
      background: #0b101b;
      color: #e2e8f0;
      font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      padding: 2rem;
    }
    main {
      max-width: 34rem;
      border: 1px solid rgba(255, 255, 255, 0.12);
      border-radius: 12px;
      background: #111827;
      padding: 2rem;
      line-height: 1.6;
    }
    h1 { margin: 0 0 0.75rem; font-size: 1.5rem; color: #f8fafc; }
    p { margin: 0; color: #94a3b8; font-size: 0.95rem; }
  </style>
</head>
<body>
  <main>
    <h1>Access unavailable</h1>
    <p>${SANCTIONS_BLOCK_MESSAGE}</p>
  </main>
</body>
</html>`;
