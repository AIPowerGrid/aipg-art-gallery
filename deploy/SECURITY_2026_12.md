# December Frontend Dependency Qualification

## Scope

Security-only candidate, separate from Studio's requested newest-first grid.
This document does not record a production activation. It changes no application
handlers, schema, Grid admission, billing policy, model defaults or session protocol.
The Linux isolation test's fixed probes use a sandboxed shell for multicall
coreutils compatibility on the newer Ubuntu runner. Its input/host-secret/
capability/environment/network assertions are unchanged; no production Go
function or sandbox restriction is altered.

The refreshed Go gate also requires Go1.26.11 for GO-2026-6859/GO-2026-6809,
OpenTelemetry1.47.0 for GO-2026-6974, and the upstream Gorilla WebSocket mask
fix `v1.5.4-0.20240701034025-d67f41855da4` for GO-2026-6278. The official Go
builder is digest-pinned; bundle creation/verification bind the same exact
toolchain. Source call-graph and compiled/container-binary scans remain
independent gates. Symbol reachability is not proof that every vulnerability's
runtime prerequisites were exposed on the deployed app.

The December7 refreshed production audit found high/critical dependencies in
the October lockfile. The candidate pairs Next/ESLint16.5.1, ws8.23.1,
follow-redirects1.16.3 and native Zod4.6.7, with compatible XML/parser/browser-
metadata/process-spawning patches. The unused Firecrawl SDK is removed; no
application source imports it. The official Coinbase CDP1.64.0 release now
supports native Zod4. SDK wallet choices and Base network remain unchanged.
That official SDK imports its declared optional x402 peers during bundling;
the candidate pins the four required official2.29.0 libraries. This satisfies
module resolution only and adds no payment route, agent commerce feature,
transaction permission or change to Grid billing.

Reown AppKit Wallet1.8.19 still requires Zod3 upstream. Its explicit local port
preserves the three formerly optional `any` fields and replaces its generated
Zod3 declarations with native Zod4 declarations. It retains the original
installed Reown license and marks changed files. This is a maintained local
port, not an upstream-supported release or a declaration compatibility waiver.

## Reproduction

The declaration input is `packages/wallet/src/W3mFrameSchema.ts` at upstream
commit `9f025c2fae0684544117bbca755dbb39f1e9606f`, tagged
`@reown/appkit-wallet@1.8.19`. Download the source without modification; the
generator rejects a different SHA256 before compiling:

```sh
node scripts/build-reown-schema-declarations.mjs /path/to/W3mFrameSchema.ts
```

The generator preserves the original generic literal types and SDK types,
applies only the same three optional fields through the TypeScript AST, and
emits declarations using the installed pinned compiler. Runtime edits remain
explicit in the version-bound patch. Normal installs require no network source
download or compiler: `patch-package --error-on-fail` applies the checked patch.

The633-case frame fixture was extracted from the previously captured original
SDK baseline only after its exact source SHA256 matched the installed original.
It is not regenerated from the candidate validators. To independently compare:

```sh
original="$(mktemp -d)"
npm install --prefix "$original" --ignore-scripts --no-audit --no-fund \
  @reown/appkit-wallet@1.8.19
node scripts/compare-reown-schemas.mjs "$original"
```

Use no credentials or real wallet data. The comparator requires the original
Zod3.22.4 and exact schema hash. This original graph is vulnerable and exists
only for offline comparison; never deploy it. It checks accepted/rejected
inputs, parsed output and thrown-error classes, not validation-error prose.
The local candidate passed8,784 nested variations, including1,110 accepted by
the original, with zero differences. That is bounded evidence, not exhaustive
protocol equivalence.

## Release Gates

1. Clean Node22 full and production-only lockfile installs apply the patch.
2. Production audit has no high/critical findings; initial candidate reports
   zero known vulnerabilities at every severity.
3. Runtime schema replay, typed SDK contracts, full Jest/build/privacy checks
   and production-build browser suite pass. The injected-wallet fixture uses
   real RainbowKit/wagmi, explicitly rejects signing, keeps Google identity
   intact and tests disconnect/reload at390/1280pixels. It is not a hardware,
   mobile pairing, real Base popup, successful SIWE or funded-generation proof.
4. Review exact source, required PR/main checks and protected-main artifact
   provenance. Host runtime, compatible security-patched rollback, restored-
   backup/race and drained activation checks remain required.

Do not reselect an older vulnerable release as the normal rollback for the
layout change. Preserve receipts, environment and ingress. Record exact SHAs,
artifacts and live verification privately at activation, then update the main
release runbook with non-sensitive acceptance evidence.
