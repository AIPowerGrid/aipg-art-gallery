# app — Next.js App Router (pages + route handlers)

## Purpose

The web app's routes. Server/client React pages for the gallery experience plus server-side
route handlers for things that must not run in the browser — including wallet authentication.

## Ownership

- Pages: `page.tsx` (home), `create/` (Studio + Director), `3d/`, `gallery/`, `favorites/`,
  `profile/`, `join/`, `auth/login/`. `layout.tsx` + `globals.css` — shell + global styles.
- Retired wallet-auth route handlers:
  - `auth-api/nonce/route.ts` and `auth-api/verify/route.ts` return `410`.
    The live path is the Go `/api/auth/wallet/*` broker to Core so wallet and
    Google sessions share one canonical account.
- Other route handlers:
  - `api/download/route.ts` — proxied media download with a **strict CDN hostname allowlist**
    (`images.aipg.art`, `media.aipg.art`, and the exact account-specific R2
    hostname in `next.config.mjs`), `redirect: 'manual'` (no redirect
    following → SSRF-safe), and a sanitized `Content-Disposition` filename.
    Require HTTPS, no URL credentials or nonstandard port. The explicit
    outbound URL is rebuilt from a fixed allowed origin with only parsed path
    and query copied; never fetch the raw request URL or resolve a // path as
    a new authority. Fragments do not reach the upstream request.
    The explicit
    `image=1` shot-preview mode adds PNG/JPEG/WebP-only MIME, a streamed10MiB
    ceiling,30-second deadline, no-store/nosniff and redacted failures. Reject
    declared/actual oversized bodies and cancel reads; normal video download
    remains separate. Browser decode/crop still validates usable image data.
  - `api/og/route.tsx` + `og/route.tsx` — dynamic Open Graph images.
  - `auth/callback/route.ts` — legacy Supabase OAuth callback; the live Google path uses
    Google Identity Services and the Go `/auth/google` endpoint.

## Local Contracts

- Pages talk to the backend through `lib/api.ts` — do not `fetch` the Go API directly from a
  page. Auth state comes from `lib/` stores/hooks.
- Generation requires Google or wallet authentication. The create page displays
  Core's total spendable and purchased balances, shows promotional/daily
  pockets only when their Core `active` flags are true, and renders the
  Core-owned model quote before submission. No local free counter or price book.
  A `402` links to Console funding with a return target.
- Studio surfaces the latest current-account job's terminal error next to the
  prompt, including after reload. A newer job supersedes old failure messages;
  never show another account's persisted job error or automatically retry it.
- `/auth/login` is the single logged-out entry point: Google appears first and
  wallet providers second. Wallet connection becomes an explicit `Link wallet`
  action after Google authentication.
- Completed creation details expose Core's copyable `gridJobId` receipt handle
  while preserving the separate Gallery job ID used for local polling and
  publishing.
- `/join` redirects an already-authenticated Google or wallet session to
  `/create`; wait for the authoritative `/auth/me` check before deciding. It is
  a legacy account-benefits page, not a second navigation entry point, and must
  not advertise local free generations or unlimited usage. A valid cookie is
  sufficient even when no browser wallet is currently connected.
- `/create` clears an uploaded source when selection moves to a model without
  `img2img`/`img2video`; incompatible source state must never ride a later job.
  Explicit model changes also clear a selected LoRA when the target declares
  no adapter support, so a hidden old adapter cannot enter a MOSS request.
- `/create` treats an explicit live-model `offline` status as unavailable:
  identify the model as offline and disable both button and Enter-key submission.
- `/create` keeps Advanced settings scoped to the selected model, offers native
  batch only for certified text-to-image flows. Active/newest image jobs occupy
  the first (leftmost) card of the same Recent creations masonry grid, never a
  separate featured preview. Cards retain intrinsic image proportions and
  click-to-enlarge. `supportsImageBatch` admits only
  explicitly qualified, online Z-image/Klein/Krea text-to-image selections;
  missing status, source images and other models hide/reset batch. Core remains
  the admission and billing authority. Older work links to `/profile`.
- `/profile` is the account-owned creation library for Google and wallet
  sessions. Load creations through `/gallery/me`; wait for `sessionChecked`
  before loading or redirecting, and never gate the page itself on a connected
  browser wallet.
- The public gallery search and filter controls form one constrained flex row.
  Search may shrink, but controls must remain inside the viewport without
  absolute positioning or overlap at phone and narrow-window widths.
- Standalone music is intentionally absent from `aipg.art`; it belongs to
  `aipg.music`. Do not restore an `/audio` page here.
- `/create/director` is the authenticated timeline editor for chained image-conditioned
  video segments. It uses the same owner-bound job API and Core credit enforcement as the
  standard create page. It displays Core-owned first-frame and selected-segment quotes,
  links `402` responses to Console funding, and exposes copyable Core receipt IDs after
  completion. Browser project/audio persistence is local convenience, not authority.
- Studio `/create?type=video` owns LTX-2.5 clip generation under the same header
  and Image/Video selector as images. Image catalog controls must not expose
  legacy video models or submit a legacy video job. Mode switching preserves
  independent in-memory drafts; reload keeps the URL-selected mode and existing
  owner-bound request recovery, not uploaded inputs. Login gates generation,
  not mode discovery. Director opens directly into assembly under the shared
  site header and disables legacy generation, including queue/recovery callbacks.
  Explicitly adding a finished current-account clip imports its existing output,
  never submits a new job. Assembly never fetches obsolete render quotes.
  Source modes remain governed by independent authenticated server capabilities.
- **`proxy.ts` (repo root)** sets per-request CSP. Browser API traffic is
  same-origin `/api`; keep any exceptional external connection origin explicit.
- **`layout.tsx`** passes the request cookie into the SSR-enabled wagmi provider; keep
  wallet storage cookie-backed so public gallery content remains server-renderable.
  Wallet auto-auth is forbidden: reload, connector hydration, network changes,
  and wallet disconnect must never open a provider or request a signature.
- `/auth/login` is the sole full-page sign-in entry point. Google and wallet are
  equal explicit choices; connecting a wallet does not imply SIWE unless the
  user chose the wallet sign-in action.
- **Route handlers run on the server.** The `download` proxy must keep its exact-hostname
  allowlist + `redirect: 'manual'`. Any new outbound-fetch handler needs the same discipline.
- **Do not revive a local wallet issuer.** Core must issue and consume the
  service-, subject-, origin-, wallet-, and nonce-bound challenge. The Go server
  alone mints the Gallery cookie after Core returns the canonical account.
- Only `NEXT_PUBLIC_*` env vars are safe in client components; route handlers may read non-public
  vars (`JWT_SECRET`, `AUTH_COOKIE_DOMAIN`, `AUTH_COOKIE_SECURE`).

## Work Guidance

- New page → use `lib/api.ts` for data and existing stores/hooks for auth; reuse `components/`.

## Verification

- `npm run build` (App Router type/route check, Node ≥20.9) + `npx tsc --noEmit`.

## Child DOX Index

- None — leaf.
