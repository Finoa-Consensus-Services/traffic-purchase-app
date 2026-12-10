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
