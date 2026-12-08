# Dependency Security Ports

## Purpose

Application-local, version-bound dependency patches. Preserve third-party
licenses in the installed packages; modified files carry a change notice.

## Local Contracts

- `@reown+appkit-wallet+1.8.19.patch` ports the native validator to Zod4.6.7.
  Exactly three formerly optional fields remain explicitly optional. The
  declaration replacement is generated from the exact upstream TypeScript,
  not hand-written broad types or the incompatible Zod3 declarations.
- `patch-package --error-on-fail` runs on full and production-only installs.
  Do not suppress failure, match arbitrary versions or use `zod/v3`.
- Requalify runtime outputs, TypeScript contracts and actual wallet connectors
  on every SDK update. Remove the port when an upstream-compatible release
  replaces it. This is not an upstream-supported SDK release.

## Verification

- `npm ci` and `npm ci --omit=dev` must apply the patch.
- `node --test scripts/wallet-schema.test.mjs` before and after pruning.
- `npx tsc --noEmit`, production build and wallet browser checks.
- Reproduction and independent comparison: `deploy/SECURITY_2026_12.md`.
