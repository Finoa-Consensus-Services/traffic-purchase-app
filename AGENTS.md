<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Traffic Purchase App guardrails

### Wallet operations must always terminate

- Treat connect, approval, signing, and submission as state machines with terminal
  outcomes for success, rejection, popup blocked, popup/tab closed, timeout,
  disconnect, and provider failure.
- A terminal outcome must release every busy flag, timer, listener, popup reference,
  and PartyLayer/native-operation lock so the next attempt can start immediately.
- Distinguish a user closing Vala before authentication from Vala closing its own
  window after a valid `SPLICE_WALLET_IDP_AUTH_SUCCESS` message.
- Preserve the browser's real `WindowProxy` identity. Do not proxy popup objects when
  an SDK compares `MessageEvent.source` with the object returned by `window.open`.
- Add a regression test that cancels the first attempt and proves the second attempt
  succeeds whenever wallet lifecycle code changes.

### Never guess whether a transaction was submitted

- A definite wallet rejection may return to Review and allow retry.
- A timeout, disconnect, missing callback, or malformed response after submission is
  an unknown outcome. Do not submit again until ledger reconciliation proves the
  first command did not execute.
- Prefer PartyLayer receipts and `tx:status` events. Use ledger completion lookup
  next, and use Loop Data only as a final confirmation fallback.
- Loop signs and submits in `prepareExecute`/`prepareExecuteAndWait`; do not require a
  separate `signTransaction` capability.
- Forward PartyLayer `failed` and `rejected` events as terminal failures instead of
  leaving the UI waiting for a timeout.

### Ledger reads stay on the request that already works

- Send completions as `resource: "/v2/commands/completions"` with
  `query: { limit: "100", stream_idle_timeout_ms: "500" }`
  (`COMPLETIONS_RESOURCE`, `COMPLETIONS_QUERY`). A `?` on `resource` makes Loop's
  ledger proxy answer "Ledger access unavailable", and PartyLayer reports that as
  "network readiness failed" even when the purchase flow is only retrying a lookup.
- PartyLayer forwards `requestMethod`, `resource`, and `body`, and drops `query`.
  Put the completions query back only in `ledgerApiArgsForVala`, and only when that
  resource arrives without one. Leave Loop and direct CIP-0103 on the shared request.
- Copy those query values from the working CIP-0103 call. A longer
  `stream_idle_timeout_ms` makes Vala return no completion.
- An `OffsetCheckpoint` is a cursor. Set the next `beginExclusive` to its offset and
  read again until the command's completion arrives or the attempts run out.
- A regression test must show Loop's completions `resource` has no query string, and
  that the Vala wrapper adds `COMPLETIONS_QUERY` when PartyLayer omitted it.

### Traffic purchase identity

- The validator the user selects in step 1 is the **traffic beneficiary** (the
  `member-id` in the purchase memo). It is not required to be the validator that
  signs or submits the transaction. The connected wallet’s party submits from its
  own participant, which is usually a different validator. Never block or warn on
  purchase flow grounds that assume the selected validator must “submit” or must
  have spare traffic to submit; zero **available** bytes on the target validator is
  a normal reason to buy. Copy, tests, and product logic must keep **target
  validator** (who receives traffic) separate from **wallet participant** (who
  pays and submits).

- The Token Standard receiver is the reserved party compiled into Splice,
  `splice_traffic-manager::1220…abcd`
  (`RESERVED_TRAFFIC_PURCHASE_RECEIVER_PARTY_ID`). DevNet and MainNet use that same
  party. A transfer takes the traffic-purchase path only when `transfer.receiver`
  equals it.
- Read `sv.migration_id` for the network being purchased on. An explicit
  `NETWORK_INFO_URL` wins. Otherwise `networkInfoUrl()` follows `APP_NETWORK` and
  `SCAN_BASE_URL`; DevNet is
  `https://docs.dev.global.canton.network.sync.global/info`. The unset default is
  MainNet. Splice sums `MemberTraffic.totalPurchased` for the synchronizer's own
  migration and raises the allowance only when that sum is already higher, so one
  purchase's contract total is not evidence of which migration id to send.
- A push to the GitHub feature branch does not update DevNet. Morpheus
  `helmfile-apply` runs from the protected GitLab branch. Call a change deployed
  only after that pipeline has applied it.

### Session and adapter compatibility

- Clear stale wallet persistence and recreate the PartyLayer client when a session
  is unauthorized, disconnected, on the wrong network, or being switched. Preserve
  Loop's adapter across that reset: its SDK owns one CIP-0103 provider per page, so
  rerunning `loop.init` makes the existing provider stale and breaks reconnect.
- Keep Canton network aliases explicit (`canton:devnet` and
  `canton:da-devnet`) and verify the wallet network after connection.
- Feature-detect Ledger API methods. Loop adapters may need ACS reads without
  `ledger-end`; if every balance request fails, surface the wallet error rather than
  reporting a zero balance.
- Preserve official adapter behavior when wrapping a wallet. Test popup timing,
  connect acknowledgements, provider identity, restore, teardown, and retry.

### UI regressions need realistic data and viewports

- Completed purchase steps must remain clickable for backward navigation without
  clearing the validator, amount, or wallet state.
- The Buy page Home link targets `https://devnet.trafficpurchase.cc/`.
- Account for `--banner-h` when using viewport-height layouts; do not stack a Devnet
  banner on top of an unconditional `100vh` app shell.
- Test the Validator stage at a 1512x820 viewport with a production-length Canton ID
  and assert that the document does not scroll. Longer later stages may scroll.
- Test overflow with real-length party, member, synchronizer, contract, and update
  identifiers, not short fixtures alone.

### Dependency and verification gates

- `@fivenorth/loop-sdk@0.17.0` requires TypeScript `^5`; keep the app on a compatible
  TypeScript 5 release unless the SDK peer range changes.
- Before landing wallet or purchase-flow work, run a clean install, unit/API tests,
  TypeScript, production build, the full browser suite, and gitleaks.
- Every reported bug gets a regression test for the exact failure mode. A targeted
  rerun may diagnose a flaky test, but the full suite must pass afterward.
- Never use `--force` or `--legacy-peer-deps` to hide an install conflict.

### Git provenance

- Commits are authored and committed by `Lucas N. <lucas.naundorf@finoa.io>`, signed
  with Lucas Naundorf's GPG key, and contain no AI or co-author attribution.
- Verify the signature and commit message before pushing. Keep GitHub and GitLab
  feature branches on the same commit.
