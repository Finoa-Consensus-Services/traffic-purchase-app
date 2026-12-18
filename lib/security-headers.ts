export type SecurityHeader = {
  key: string;
  value: string;
};

/**
 * Baseline HTTP response security headers applied to every route via next.config.ts.
 *
 * CSP restricts framing (`frame-ancestors 'none'`) without blocking wallet SDK popups,
 * browser extensions, or Next.js hydration scripts. Transport security (HTTPS + HSTS)
 * is enforced at Cloudflare edge with app-layer defense-in-depth in `proxy.ts`.
 */
export const SECURITY_HEADERS: readonly SecurityHeader[] = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  },
];

/**
 * Override framing headers for static legal PDFs served under `/documents/:path*`
 * so `/terms` and `/privacy` can embed them in a same-origin `<iframe>` while
 * keeping third-party framing blocked.
 */
export const LEGAL_DOCUMENT_HEADERS: readonly SecurityHeader[] = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
];
