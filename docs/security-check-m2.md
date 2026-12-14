# Internal Security Assessment for Canton Traffic Purchase App (Milestone 2)

| Field | Value |
| --- | --- |
| **Application** | Canton Traffic Purchase App (`Finoa-Consensus-Services/traffic-purchase-app`) |
| **Milestone** | Milestone 2 (M2), internal security check |
| **Assessment Date** | 2026-12-10 (post-deploy verification updated 2026-12-11; Cloudflare API rate limiting documented 2026-12-14) |
| **Branch / PR** | `main` (`6bbab44`, merged via [PR #16](https://github.com/Finoa-Consensus-Services/traffic-purchase-app/pull/16)) |
| **Live Deployment Checked** | DevNet (`https://devnet.trafficpurchase.cc/`, `https://app-devnet.trafficpurchase.cc/buy`) and TestNet (`https://testnet.trafficpurchase.cc/`, `https://app-testnet.trafficpurchase.cc/buy`) |
| **Settlement Network** | Canton DevNet (`global-domain::1220be58c29e65de40bf273be1dc2b266d43a9a002ea5b18955aeef7aac881bb471a`, `migration_id = 1`) |
| **Verdict** | **PASS for M2.** Zero Critical or High findings; all in-app Low findings (**L-1**, **L-2**, **L-3**) and app-layer HTTPS/HSTS (`Strict-Transport-Security: max-age=86400`) verified live across DevNet and TestNet hosts on 2026-12-11; Cloudflare long-horizon edge HSTS (`max-age>=31536000`) tracked as an operational edge upgrade; Cloudflare rate limiting on public `/api/*` BFF routes limits abusive request volume before traffic reaches the Next.js origin. |

---

## 1. Executive Summary

The Canton Traffic Purchase App is a **non-custodial transaction preparation web application** for purchasing Canton Network validator traffic using unlocked Canton Coin (CC). The application prepares unsigned Token Standard (`TransferFactory_Transfer`) or legacy (`AmuletRules_BuyMemberTraffic`) commands; private keys, transaction approval, signing, and ledger submission remain strictly inside the user's external CIP-0103 / native wallet (Loop, Vala, or Console Wallet).

This M2 internal security assessment combines:
1. **Static & architectural review** across all seven end-to-end application flows, API routes, wallet adapters, client storage, and CI security gates.
2. **Active verification against the deployed TestNet environment** (`testnet.trafficpurchase.cc` and `app-testnet.trafficpurchase.cc`), probing TLS, HTTP redirects, response headers, CORS posture, input validation, path traversal handling, receiver pinning, and client HTML/bundle secret hygiene.
3. **Live on-ledger Canton DevNet transaction verification** across all three supported wallets (Loop, Vala, Console Wallet).
4. **Immediate M2 remediation** of every actionable in-app hardening finding identified during the live check, verified by unit/API tests, TypeScript checks, production build, Playwright E2E suite, CodeQL, and Gitleaks.

---

## 2. Architecture & Trust Boundaries

```text
+-------------------+       HTTPS / TLS 1.3       +--------------------------+
|   User Browser    | <-------------------------> |  Cloudflare Edge Proxy   |
|  (Next.js App +   |                             +------------+-------------+
|  CIP-0103 / Native|                                          |
|  Wallet Adapters) |                                          v
+--------+----------+                             +--------------------------+
         |                                        |  Next.js Server (App)    |
         | Wallet RPC / postMessage / Popup       |  - proxy.ts (HTTPS/HSTS) |
         v                                        |  - /api/quote, /pricing  |
+-------------------+                             |  - /api/lookup           |
|  External Wallet  |                             |  - /api/purchase/*       |
| (Loop / Vala /    |                             +------------+-------------+
|  Console Wallet)  |                                          |
+--------+----------+                                          | Server-only secrets
         |                                                     | (SCAN_BEARER_TOKEN,
         | Signed Command                                      |  REGISTRY_BEARER_TOKEN,
         v                                                     |  KEYCLOAK_CLIENT_SECRET)
+-------------------+                                          v
|  Canton Network   | <---------------------------+--------------------------+
|  (Participant /   |                             | Public Scan, Token       |
|   Synchronizer)   |                             | Registry & Network Info  |
+-------------------+                             +--------------------------+
```

### Trust Boundaries
1. **Browser ↔ Wallet**: The browser holds no signing key. Every transfer requires explicit wallet authentication, network verification, and user confirmation of the unsigned command.
2. **Browser ↔ Next.js Server**: All API inputs are untrusted. Upstream Scan, Registry, and Network Info URLs are server-side configuration only (never browser-controlled).
3. **Next.js Server ↔ Upstream Services**: Server credentials (`SCAN_BEARER_TOKEN`, `REGISTRY_BEARER_TOKEN`, `KEYCLOAK_CLIENT_SECRET`) reside strictly in server-only modules (`lib/scan.ts`, `lib/server/registry-auth.ts`) and are never prefixed with `NEXT_PUBLIC_`.
4. **Edge ↔ Origin**: Cloudflare terminates public TLS 1.3, redirects cleartext HTTP (`301`), and applies **rate limiting rules on `/api/*`** (quote, lookup, pricing, purchase-context, path-status, transfer-context, confirmation, health) so bursty or automated clients are throttled or blocked at the edge before they consume origin CPU or upstream Scan/registry quota. Legitimate browser traffic from the purchase UI stays under those limits during normal use; blocked or challenged responses may be HTML rather than JSON, which the app treats as an unavailable BFF response rather than surfacing raw parse errors. Application-layer enforcement remains in `proxy.ts` (`308` redirect + `Strict-Transport-Security`) and `next.config.ts` response security headers.

---

## 3. Verification Evidence

### 3.1 Live DevNet Settlement Proof (All 3 Wallets)
All three wallets completed live Token Standard traffic purchases of **170.0294717752 CC** to the reserved Splice traffic receiver `splice_traffic-manager::1220000000000000000000000000000000000000000000000000000000000000abcd` (full matrix including other PartyLayer-supported wallets in [docs/wallet-compatibility-matrix.md](wallet-compatibility-matrix.md)):

| Wallet | Payer Party | Target Validator | Recorded (UTC) | Ledger Update (Lighthouse) |
| --- | --- | --- | --- | --- |
| **Loop** | `32ba6058f679…ae8301` | `PAR::FCS-3::12200fd9…f3d63` | 2026-12-08 10:19:20 | [`122019078737…0773ede`](https://lighthouse.devnet.cantonloop.com/transactions/122019078737da80a514682ac611b93919bc428f31c21d0052a99dfecc9020773ede) |
| **Vala** | `lunar::1220ded3…5f422b` | `PAR::FCS-3::12200fd9…f3d63` | 2026-12-08 10:20:49 | [`1220e51cf660…9d9adec7`](https://lighthouse.devnet.cantonloop.com/transactions/1220e51cf660776305cc962ea66e1248324889af884e1ab278bab4aafd838d9adec7) |
| **Console** | `consolewallet-testtrafficapp::1220a6ca…fd91a` | `PAR::FCS-1::12202f4b…ce395` | 2026-12-09 15:52:08 | [`12209935702d…a683b9d54`](https://lighthouse.devnet.cantonloop.com/transactions/12209935702d1fcb0b38922be34068a1b176fd8b508bfb9268abea7660ea683b9d54) |

### 3.2 Live Endpoint & Header Verification (2026-12-10 Pre-Merge & 2026-12-11 Post-Deploy)

| Check | Target | Observed Result |
| --- | --- | --- |
| Cleartext HTTP → HTTPS redirect | `http://testnet.trafficpurchase.cc/`, `http://app-testnet.trafficpurchase.cc/`, `/buy`, `/api/health`, `http://devnet.trafficpurchase.cc/`, `http://app-devnet.trafficpurchase.cc/` | `301 Moved Permanently` → `https://…` at Cloudflare |
| Cloudflare rate limiting (`/api/*`) | `https://app-devnet.trafficpurchase.cc/api/*`, `https://app-testnet.trafficpurchase.cc/api/*` (and matching hosts on `devnet` / `testnet` marketing roots where API routes are exposed) | **Operational control (documented 2026-12-14)**: Cloudflare **Rate limiting** / WAF rules throttle or block excessive request rates to public BFF paths (`/api/quote`, `/api/lookup`, `/api/pricing`, `/api/purchase-context`, `/api/purchase/path-status`, `/api/purchase/transfer-context`, `/api/purchase/confirmation`, `/api/health`) before the Next.js origin or Scan/registry backends are saturated. This complements in-app validation and is not a substitute for server-side input bounds. |
| TLS protocol & certificate | `https://app-testnet.trafficpurchase.cc/api/health` | `TLSv1.3` (`AEAD-CHACHA20-POLY1305-SHA256`), `ALPN h2`, `alt-svc: h3=":443"`, Let's Encrypt cert (`CN=trafficpurchase.cc`, valid to Feb 10, 2027) |
| CORS policy (`Origin: https://evil.example`) | `GET /buy`, `GET /api/quote` | No `Access-Control-Allow-Origin` returned (same-origin enforced) |
| Health, quote, pricing, context, path-status | `/api/health`, `/api/quote`, `/api/pricing`, `/api/purchase-context`, `/api/purchase/path-status` | All `200 OK` against live DevNet Scan (`migrationId: 1`, `minTopupBytes: 200000`, reserved receiver configured) |
| Lookup malformed JSON / missing fields | `POST /api/lookup` | `400` with structured JSON error |
| Lookup path traversal (`../../admin`, `../../etc`) | `POST /api/lookup` | Safely URL-encoded (`..%2F..%2Fetc`) before Scan request; rejected with `400` |
| Confirmation input validation & recency | `POST /api/purchase/confirmation` | Stale / malformed requests rejected with `400`; `Cache-Control: no-store` set |
| HTML secret scan | `GET /buy` | Zero occurrences of `SCAN_BEARER_TOKEN`, `REGISTRY_BEARER_TOKEN`, `KEYCLOAK_CLIENT_SECRET`, or bearer JWTs |
| Legal & 404 routes | `/terms`, `/privacy`, `/imprint`, `/nonexistent-security-probe` | `200`, `200`, `200`, `404` respectively |
| Live HSTS & HTTP security headers (**post-deploy 2026-12-11**) | `https://devnet.trafficpurchase.cc/`, `https://app-devnet.trafficpurchase.cc/buy`, `https://testnet.trafficpurchase.cc/`, `https://app-testnet.trafficpurchase.cc/buy` | All four hosts emit `strict-transport-security: max-age=86400`, `content-security-policy: frame-ancestors 'none'`, `x-frame-options: DENY`, `x-content-type-options: nosniff`, `referrer-policy: strict-origin-when-cross-origin`, and `permissions-policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()`; `x-powered-by` removed (verified closing **L-1** and app-layer **M-1**). |
| Live `transfer-context` receiver & synchronizer pinning (**post-deploy 2026-12-11**) | `POST https://app-devnet.trafficpurchase.cc/api/purchase/transfer-context`, `POST https://app-testnet.trafficpurchase.cc/api/purchase/transfer-context` | Arbitrary `receiverPartyId` (`attacker::1220`) and mismatched `synchronizerId` (`wrong-sync::1220`) both rejected with `HTTP 400` (verified closing **L-2**). |

---

## 4. Flow-by-Flow Security Assessment

### Flow 1: Edge Transport, Routing & HTTP Security Headers
- **Controls**:
  - Cloudflare terminates TLS 1.3 and redirects cleartext HTTP requests (`301`) across TestNet and DevNet hosts.
  - Cloudflare **rate limiting on `/api/*`** caps abusive traffic to the BFF (lookup floods, quote scraping, confirmation oracle spam) at the edge. Rules apply per Cloudflare zone configuration on `trafficpurchase.cc` and its subdomains; tune thresholds alongside Scan/registry capacity and legitimate wallet reconnect behavior.
  - Application-layer `proxy.ts` + `lib/https-transport.ts` enforces `308 Permanent Redirect` for any cleartext `x-forwarded-proto: http` request reaching the origin on allowlisted hosts (`devnet.trafficpurchase.cc`, `app-devnet.trafficpurchase.cc`, `testnet.trafficpurchase.cc`, `app-testnet.trafficpurchase.cc`) with path sanitization blocking protocol-relative (`//`), backslash, null-byte, and CRLF open-redirect/header-injection vectors, and emits `Strict-Transport-Security: max-age=86400` on HTTPS requests.
  - `next.config.ts` (`lib/security-headers.ts`) disables `X-Powered-By` and attaches `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Content-Security-Policy: frame-ancestors 'none'`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy` on every route.
- **Residual action**: Enforce **Always Use HTTPS**, **Automatic HTTPS Rewrites**, and **HSTS** directly in **Cloudflare** (SSL/TLS → Edge Certificates) for `trafficpurchase.cc` and all subdomains as the primary edge transport control (Finding **M-1**).

### Flow 2: Validator Lookup, Synchronizer Selection & Saved Address Book
- **Files**: `app/api/lookup/route.ts`, `lib/validator/normalize-member-id.ts`, `lib/validator/address-book.ts`.
- **Controls**:
  - Strict JSON and non-empty field validation (`query`, `domainId`).
  - All dynamic path segments forwarded to Scan are encoded with `encodeURIComponent`.
  - Multi-participant party resolutions are capped at 8 participants; `availableBytes` is clamped at `>= 0`.
  - Saved validators are persisted client-side in cookie `traffic-purchase-validators` with `SameSite=Strict`, `Secure` on HTTPS origins, max 20 entries, 40-char label cap, and 3800-byte size cap. Choosing a saved validator always re-runs live Scan lookup and renders the full member ID to prevent cookie-tampering confusion.

### Flow 3: Pricing, Quote Freshness & Slippage Protection
- **Files**: `app/api/quote/route.ts`, `app/api/pricing/route.ts`, `lib/purchase/quote-validity.ts`, `hooks/useTrafficPurchase.ts`.
- **Controls**:
  - `SCAN_BASE_URL` and `TRANSFER_REGISTRY_BASE_URL` are server-side constants; no SSRF vector exists from client inputs.
  - Quotes expire at `opensAt + tickDuration`; `< 60s` displays `warning`, and the final `10s` (`QUOTE_BLOCK_MS`) hard-blocks submission. Missing round contract IDs fail closed.
  - Prices are re-fetched on entering Review, again on Confirm (`assertPurchasePrice`), and validated a third time against server-fetched `ExternalPartyConfigState` pricing before opening the wallet. Any CC amount drift or open-round contract mismatch aborts cleanly and returns to Review without invoking the wallet.
  - Network minimum top-up (`>= 200,000` bytes and minimum USD threshold) is enforced before submission.

### Flow 4: Wallet Connection, Session Lifecycle & Adapter Isolation
- **Files**: `components/DappProvider.tsx`, `lib/dapp/loop-cip103-adapter.ts`, `lib/dapp/partylayer-vala-adapter.ts`, `lib/dapp/vala-partylayer-provider.ts`, `lib/dapp/console-cip103-adapter.ts`, `lib/dapp/saved-wallets.ts`, `lib/purchase/wallet-switch.ts`.
- **Controls**:
  - **Terminal state machines**: Connect, approval, signing, and submission always resolve to terminal outcomes (`success`, `rejected`, `popup blocked`, `closed`, `timeout`, `disconnected`, `provider error`), releasing busy flags, timers, listeners, popup handles, and operation locks so immediate retries succeed.
  - **Network verification**: All adapters normalize Canton network aliases (`canton:devnet`, `canton:da-devnet`, `CANTON_NETWORK_DEV`) and reject wrong-network sessions.
  - **Loop**: Clears stale `loop_connect` / `partylayer_active_session` entries on unauthorized or wrong-network sessions while preserving Loop's singleton page-scoped provider; queries `/v2/commands/completions` without query strings on `resource`.
  - **Vala**: Uses `@vala-wallet/dapp-sdk`'s official `ValaProvider` via `partyLayerValaAdapterFactory`. Both `ValaProvider.navigate()` and `partylayer-vala-adapter.ts` `openPopup()` enforce exact origin matching against the configured Vala host before opening or navigating popups. Authentication messages require `event.origin === walletHost` and `event.source === login.popup`; closing the login window before `SPLICE_WALLET_IDP_AUTH_SUCCESS` ends the attempt with a retryable rejection. `vala-partylayer-provider.ts` restores the completions query Vala requires.
  - **Console Wallet**: Speaks Console's native `consoleWalletPixelplex` (`@console-wallet/dapp-sdk@3.0.0`) protocol, verifying `event.source === window`, `target`, and request correlation `id`; reads unlocked `Splice.Amulet:Amulet` contracts via `GET_ACTIVE_CONTRACTS`; strips unexpected execute fields via `consoleExecuteFields` allowlist; preserves `code: 4001` rejection semantics; clears cached tokens and pending requests on disconnect.
  - **Custom remote wallets & approval links**: `isWalletUrl()` (`lib/local-preview.ts`) requires `https:` in production builds (blocking cleartext `http:`, `javascript:`, and `data:`); `safeApprovalUrl()` validates every blocked-popup and wallet-interaction `approvalUrl` before storing or rendering `<a href={…}>` (`DappProvider`, `PartyLayerModal`, `WalletDialog`, `BuyWizard`, `lib/dapp/tx-match.ts`).

### Flow 5: Holdings Discovery, Command Construction & Review Gating
- **Files**: `lib/purchase/amulet-ledger.ts`, `app/api/purchase/transfer-context/route.ts`, `lib/purchase/build-token-standard-transfer.ts`, `lib/purchase/buy-member-traffic.ts`.
- **Controls**:
  - Token Standard holding discovery ignores non-Amulet instruments and drops unexpired locked Holding V1/V2 contracts; Console's `Splice.Amulet:Amulet` query excludes `Splice.Amulet:LockedAmulet`.
  - Legacy `AmuletRules_BuyMemberTraffic` verifies selected input contract IDs are still active (`assertInputAmuletCidsActive`) and disclosed `AmuletRules` / open mining round contracts match the requested synchronizer.
  - `POST /api/purchase/transfer-context` pins `receiverPartyId` server-side to `pickTrafficReceiverPartyId()` (reserved `splice_traffic-manager::1220…abcd` or explicit `TRAFFIC_PURCHASE_RECEIVER_PARTY_ID`), enforces 512-char identifier limits and a 50-item cap on `inputHoldingCids`, verifies the synchronizer against the public registry (returning HTTP `400` on any mismatch or oversized payload), constructs `splice/memo` server-side from normalized `memberId`, `synchronizerId`, and `sv.migration_id`, and recalculates exact CC from disclosed `ExternalPartyConfigState` rates.
  - Review requires explicit Terms and jurisdiction self-attestation checkboxes, which reset whenever validator, amount, unit, or synchronizer changes.

### Flow 6: Submission, Double-Spend Protection & Post-Submit Reconciliation
- **Files**: `lib/dapp/transactions.ts`, `lib/purchase/pending-submission.ts`, `lib/purchase/wait-for-purchase-confirmation.ts`, `app/api/purchase/confirmation/route.ts`.
- **Controls**:
  - Definite rejections (`code: 4001`, explicit wallet/ledger rejection) release the pending guard and return to Review for safe retry.
  - Unknown post-submit outcomes (timeout, dropped callback, disconnect, browser refresh) persist a `PendingSubmission` record in `localStorage` (`traffic-purchase-pending`, expiring at `executeBefore + 2m` or 24h for legacy) and disable resubmission until ledger reconciliation resolves the attempt or the validity window expires.
  - Reconciliation follows strict precedence: PartyLayer receipt / `txChanged` → `/v2/commands/completions` (advancing `OffsetCheckpoint` cursors) → Loop Data fallback (`/api/purchase/confirmation` after 8s).
  - `POST /api/purchase/confirmation` pins `receiverPartyId` server-side to `pickTrafficReceiverPartyId()` (preventing arbitrary-party confirmation oracle queries), validates all field types, 512-char lengths, decimal `amount`, structured `splice/memo:` (`member-id`, `synchronizer-id`, integer `migration-id` via `isTrafficPurchaseMemo`), `inputHoldingCids` (1–50 items), and `submittedAfter` recency (bounded to `[now - 15m, now + 60s]`), matching only exact `TransferFactory_Transfer` records, and returns `Cache-Control: no-store`.

### Flow 7: Secrets Hygiene, XSS Prevention, Error Redaction & Supply Chain
- **Secret isolation**: `SCAN_BEARER_TOKEN`, `REGISTRY_BEARER_TOKEN`, and `KEYCLOAK_CLIENT_SECRET` are strictly server-only (`lib/scan.ts`, `lib/server/registry-auth.ts`). `bearerFrom()` ignores untrusted client `x-scan-token` headers whenever `NODE_ENV === "production"`.
- **XSS prevention**: Zero `dangerouslySetInnerHTML`, `eval()`, or `new Function()` usages exist in the codebase. All Scan, quote, and wallet error strings render as React text children through `uiErrorName`. The sole `innerHTML` assignment (`components/buy/Assembly.tsx`) renders static internal SVG geometry using React `useId()` and animation math with zero user or network input.
- **Error redaction**: `sanitizeProviderErrorMessage` (`lib/dapp/errors.ts`) strips URL credentials and query strings and redacts Canton party IDs, contract IDs, ledger update IDs, and long JWT/base64 payloads before displaying errors.
- **CI / Supply chain**: PR #16 enforces GPG-signed commits (`signed-commits`), `gitleaks`, `CodeQL` (`javascript-typescript` + `actions`), unit/API tests, Docker build, and full Playwright E2E tests.

---

## 5. Findings & Remediation Register

| ID | Severity | Area | Finding | Solution & Verification | Status |
| --- | --- | --- | --- | --- | --- |
| **M-1** | **Medium** | Transport Security (HTTPS / HSTS) | Pre-merge probe on 2026-12-10 confirmed HTTP→HTTPS `301` redirects at Cloudflare, with `Strict-Transport-Security` (HSTS) absent before PR #16 deployed. | **Verified live (2026-12-11)**: `proxy.ts` + `lib/https-transport.ts` now emits `Strict-Transport-Security: max-age=86400` on all four DevNet and TestNet hosts alongside Cloudflare's `301` HTTPS redirects. **Optional edge upgrade (Cloudflare)**: Enable Cloudflare edge HSTS (`max-age>=31536000` with `includeSubDomains`) across `trafficpurchase.cc` once all subdomains are verified HTTPS-only. | **Mitigated live** (Edge HSTS upgrade optional) |
| **L-1** | **Low** | HTTP Response Hardening | Pre-merge TestNet responses omitted `X-Frame-Options`, `Content-Security-Policy`, `Referrer-Policy`, and `Permissions-Policy`, and exposed `x-powered-by: Next.js`. | Added `poweredByHeader: false` and `SECURITY_HEADERS` (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Content-Security-Policy: frame-ancestors 'none'`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`) in `next.config.ts` + `lib/security-headers.ts` with regression test `lib/security-headers.test.ts`. Verified live across DevNet and TestNet on 2026-12-11. | **Fixed & Verified Live** |
| **L-2** | **Low** | Server-Side Receiver Pinning & Input Bounds | Pre-merge TestNet probe showed `POST /api/purchase/transfer-context` accepted an arbitrary `receiverPartyId` and returned HTTP `502` on synchronizer mismatch; `POST /api/purchase/confirmation` also lacked receiver pinning and structured memo validation, and BFF routes lacked uniform length/count caps. | Pinned `receiverPartyId` to `pickTrafficReceiverPartyId()` on both `POST /api/purchase/transfer-context` and `POST /api/purchase/confirmation`, enforced `isTrafficPurchaseMemo()` on confirmation, enforced uniform 512-char identifier limits and a 50-item `inputHoldingCids` cap across BFF routes, and mapped mismatches to HTTP `400` with regression tests. Verified live on DevNet and TestNet on 2026-12-11. | **Fixed & Verified Live** |
| **L-3** | **Low** | Production Header Override & Approval/Wallet URL Policy | `bearerFrom()` (`lib/scan.ts`) accepted client-supplied `x-scan-token` headers in production; `isWalletUrl()` allowed cleartext `http:` in production; blocked-popup `approvalUrl` values were not validated before rendering `<a href>`. | Restricted `x-scan-token` override in `lib/scan.ts` to non-production (`NODE_ENV !== "production"`); restricted `isWalletUrl()` to `https:` in production; added `safeApprovalUrl()` across `tx-match.ts`, `DappProvider`, `PartyLayerModal`, `WalletDialog`, and `BuyWizard`, and enforced exact-origin checks in `partylayer-vala-adapter.ts` `openPopup()` alongside `@vala-wallet/dapp-sdk` `navigate()`. | **Fixed in M2** |
| **L-4** | **Low** | Transitive Dependency Advisory | After removing unused direct dependencies (`@canton-network/wallet-sdk`, `@canton-network/core-ledger-client`, `@canton-network/core-splice-provider`, `@tanstack/react-query`), `npm audit --omit=dev` reports 1 low (`minimatch`) and 20 moderate transitive paths rooted in `uuid < 11.1.1` inside `@metamask/utils` (via `@canton-network/core-rpc-errors`), affecting only `v3/v5/v6` with caller-provided `buf`. Not reachable via app inputs. | Track upstream `@canton-network/*` releases that bump `@metamask/utils` / `uuid`. Do not run `npm audit fix --force` (would downgrade `@canton-network/dapp-sdk` to a breaking `1.7.1`). | **Accepted / Monitor upstream** |

---

## 6. M2 Sign-Off Checklist

- [x] Non-custodial model preserved across all flows (no keys, signatures, CC, or fiat held by operator).
- [x] All three supported wallets (Loop, Vala, Console Wallet) verified end-to-end on Canton DevNet with recorded Lighthouse transaction proofs.
- [x] Double-spend protection (`PendingSubmission` reload lock + multi-source ledger reconciliation) verified.
- [x] Stale-quote, popup-phishing, wrong-network, path-traversal, and server-secret isolation controls verified.
- [x] In-app M2 hardening fixes (**L-1**, **L-2**, **L-3**) implemented with regression tests, and `lib/https-transport.ts` extended to cover TestNet + DevNet hosts.
- [x] All CI / security gates green (`npm test`, `tsc --noEmit`, production `npm run build`, Playwright E2E, `gitleaks`, `CodeQL`, GPG `signed-commits`).
- [x] **Post-deploy live verification (2026-12-11)**: Confirmed `Strict-Transport-Security: max-age=86400`, `X-Frame-Options: DENY`, `Content-Security-Policy: frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, removal of `x-powered-by`, and `HTTP 400` receiver/synchronizer pinning on `devnet.trafficpurchase.cc`, `app-devnet.trafficpurchase.cc`, `testnet.trafficpurchase.cc`, and `app-testnet.trafficpurchase.cc`. (Extending HSTS to `max-age>=31536000` at Cloudflare Edge remains an optional follow-up for MainNet M3.)
- [x] **Edge abuse controls (documented 2026-12-14)**: Cloudflare rate limiting rules on public `/api/*` BFF routes are documented in this report (Flow 1 and §3.2) as the primary volumetric control in front of the Next.js origin and Scan/registry backends.

---

## 7. Out of Scope

- External penetration testing.
- Fiat on-ramp processing, cardholder data (PCI), partner KYC, partner iframe controls, and partner geoblocking lists.
