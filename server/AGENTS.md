# server — Go API server (grid broker, gallery, auth)

## Purpose

The backend (chi router, Go 1.26.11 minimum pinned in go.mod). The only component that talks to the grid, the on-chain
vaults, Cloudflare R2, and Postgres. Brokers image, video, and 3D generation jobs,
serves the gallery + media, validates auth sessions, runs Google One Tap sign-in, and proxies prompt enhancement.
Entry point: `cmd/api/main.go`; all routes + HTTP handlers live in `internal/app/app.go`.

## Ownership

- `cmd/api/main.go` — process entry: loads `.env`, builds `app.App`, serves `cfg.Address`.
- `internal/app/app.go` — the router + every HTTP handler (~2K LOC god-file). Routes under
  `/api`: auth (`/auth/google`, `/auth/logout`, protected `/auth/me`, Google linking, and wallet linking), `/models`, `/styles`,
  `/ai/enhance`, `/jobs`, public `/gallery` reads, and JWT-protected
  gallery/favorites reads and writes. Protected `/gallery/me` is the identity-neutral private gallery
  read path. CORS + IP rate limits (100/min global, 20/min on job create).
- `internal/config` — typed `Config` + `Load()` (all env reads live here).
- `config/model_presets.json` — local model defaults/limits merged with on-chain models.
  Create-page UI models come from repo-root `../config/styles.json`; startup discovers it
  from either the repo root or `server/`, and `STYLES_CONFIG_PATH` can override discovery.
  MOSS Image SFT BF16 matches Core's50steps/CFG3/Euler/simple
  and512..1344axis bounds; a preset never proves online capacity or governance.
- `internal/app/video_source_upload.go` brokers private, bounded chunk uploads
  for larger audio/video sources. Its process-local store belongs to
  `internal/videosource/uploads.go`; it never generates or reserves credits.

## Local Contracts

- Authenticated, CSRF/rate-limited `POST /api/images/jobs` is the scene-first
  single-image contract. Require a saved request ID, private image mode, one
  output and a positive safe `maxCostMicroUSD`; reject timelines, end images,
  masks, styles and LoRAs here. Reuse the existing owner-bound journal and
  GET-only recovery. Old servers lack this route and cannot silently ignore
  its budget field. No new migration or image-model admission follows.
  Fresh capped requests verify the delegated quote's owner/model/modality/count,
  positive cost within the ceiling, charging and Core's advertised
  `image-max-cost-micro-usd-v1` contract before journaling/dispatch. Forward
  `max_cost_micro_usd` for Core's atomic hold. Feature failure is a definite
  pre-dispatch422, not an uncertain paid submission. Omitted optional ceilings
  preserve existing request digests and the legacy image route.
- Require Go 1.26.11 and x/net 0.60.0 or newer for the current 2026 HTTP/2
  and standard-library security patches. Docker's builder is digest-pinned,
  and CI/CodeQL read the module's exact Go version. Both source and compiled-
  binary scans use govulncheck 1.9.0; advisory data remains live. Do not count
  non-reachable module findings as fixed or infer exploitability from symbols
  alone. Pass restored-data/race and deployment gates before replacing prod.
- December's candidate also pins OpenTelemetry1.47.0 and the Gorilla
  WebSocket cryptographic-mask fix `v1.5.4-0.20240701034025-d67f41855da4`.
  This updates dependencies/toolchain, not handlers or billing. Run both
  current source and compiled-binary vulnerability gates; October proof is
  historical and cannot clear a new dependency graph.
- Container builds retain Go function symbols (`-w`, not `-s -w`) for the
  compiled-binary scan. Stripping the symbol table forces govulncheck to
  module-level precision and can report unused packages as wildcard findings.
  Keep `-trimpath` and the non-root runtime; never suppress advisory IDs to
  compensate for missing inspection metadata.
  CI additionally builds the actual Linux/amd64 container, verifies its
  non-root user and scans the extracted executable rather than inferring
  container clearance from a differently linked native build.
- Keep the transitive gRPC dependency at least v1.83.2 for GO-2026-6348 and
  GO-2026-6443. The latter requires xDS server routing, which Gallery does not
  configure, but its affected transport symbol survives in the linked binary.
  Source and compiled-binary vulnerability scans plus backend race tests are
  release gates, including for frontend fixes; symbol presence alone is not
  proof of an exposed vulnerable server.
- **One handler file:** routes and handlers stay in `internal/app/app.go`; provider logic stays
  in its `internal/*` package. Env reads only in `internal/config`.
- **Graceful degradation:** ModelVault, RecipeVault, and R2 are optional and fail soft. PostgreSQL
  is different: when `POSTGRES_ENABLED=true`, it owns user and gallery persistence and must start
  successfully. Connection or migration failures stop startup rather than silently switching stores.
- Core `/v1/status/models` determines live capacity. Local presets provide UX
  shape and ModelVault enriches metadata. RecipeVault filtering is disabled by
  default until its raw checkpoint names are migrated to canonical public model
  aliases.
- **Auth:** the Go server brokers both proof paths to Core: `/auth/google`
  forwards the Google ID token, while `/auth/wallet/challenge` and
  `/auth/wallet/exchange` proxy Core-issued SIWE without exposing the Gallery
  service key. The server derives `wallet:<address>` itself; it never accepts an
  app subject from the browser. Successful proof mints the httpOnly `aipg_auth`
  cookie with the canonical Core account id and short-lived step-up token.
  Before issuing or renewing that session, the server atomically canonicalizes
  gallery rows and favorites from the login aliases actually proved in that
  request. Google-only proof must not infer a wallet; wallet-only proof must not
  infer a Google subject; the link path may migrate both. Once linked, Core's
  Google exchange returns the primary verified wallet so later Google sessions
  retain the established link without another signature.
  Protected `/auth/link-google` is the symmetric wallet-first path: the wallet
  session supplies one proof, the Google ID token supplies the other, and the
  server sends Core a server-derived `wallet:<address>` app subject. Never
  accept that merge subject from the browser. The linked Gallery session keeps
  that specifically proved address even if Core reports another primary wallet
  on a canonical account with multiple wallets.
  Local-only login is fail-closed. The server validates cookies on protected
  routes via `authMiddleware` (Bearer fallback), serves `/auth/me` and
  `/auth/logout`, and enforces the Origin allowlist on cookie mutations.
  `jwt.go` verifies HS256 with a constant-time compare + explicit `alg` check.
  Cookie attributes come from `AUTH_COOKIE_DOMAIN` / `AUTH_COOKIE_SECURE` (Secure auto-set for
  HTTPS). There is intentionally no Go wallet `/auth/verify` (removed dead, replay-prone path).
- The Gallery `users.wallet_address` column is nullable because Google and
  wallet are independent login methods. Versioned SQL in
  `internal/gallery/migrations/` is the database source of truth and repairs
  legacy `NOT NULL` schemas before Google-only profiles are written. `users.id`
  is a Postgres UUID and must remain a string in Go storage types and queries.
- Private gallery reads use protected `/gallery/me`; the legacy wallet path is owner-checked.
  Never expose unpublished prompts or media through an unauthenticated wallet lookup.
- Gallery items, favorites, and pending jobs are owned by the normalized Core
  account ID. Login-method keys are compatibility aliases for one-time,
  proof-backed migration only and must not be used for new writes.
- **Trust nothing from the client:** `CreateJobRequest.Validate()` enforces hard caps (`n`,
  steps, dimensions, prompt length). `allowedOrigins()` fails closed — never returns `*`;
  production MUST set `GALLERY_ALLOWED_ORIGINS`.
- **Grid passthrough:** generation goes through `internal/aipg` to the grid **`/v1`**
  (`POST /v1/images|videos|3d/generations`, synchronous; the legacy horde `/api/v2` is RETIRED —
  410 Gone). `internal/app/pendingstore.go` bridges the gallery's async `POST /api/jobs`
  and poll contract onto the synchronous grid call. The server holds the grid key, the
    client never does. Config paths are CWD-relative (`config/styles.json`,
    `./config/model_presets.json`) — run the server from the repo root.
- `POST /api/videos/jobs` is a separate default-off durable LTX-2.5 broker.
  `GALLERY_DURABLE_VIDEO_ENABLED=false` is the rollout default; enabling it
  requires PostgreSQL and a configured bridge at startup. The pilot also
  requires 1..10 distinct canonical Core account IDs and a fixed RFC3339 expiry
  no more than 24 hours ahead. Configure these only through
  `GALLERY_DURABLE_VIDEO_PILOT_ACCOUNTS` and
  `GALLERY_DURABLE_VIDEO_PILOT_UNTIL` in the private environment, matching Core's
  reviewed cohort and not outliving its deadline. Invalid enabled configs
  refuse startup; expired valid configs may restart for GET recovery. Every new
  quote/job rechecks canonical account/deadline. Existing owner-bound request
  replay precedes fresh admission. Never regenerate a deadline to recover
  uncertain work. The candidate `GALLERY_DURABLE_VIDEO_ADMISSION_MODE=open`
  is explicit, BF16-only and requires both pilot fields empty. Its default
  remains `pilot`; unknown modes or retained pilot restrictions fail startup.
  Public mode still requires a canonical authenticated account, the exact
  positive paid quote and Core's atomic hold. Existing NVFP4 intent replay
  remains available. `GALLERY_DURABLE_VIDEO_NVFP4_ENABLED=false` separately
  keeps fresh public NVFP4 quotes/jobs closed. Its explicit opt-in requires the
  matching Core/worker/runtime and purchased-path review; source modes remain
  BF16-only. Closing the switch preserves original replay and GET. Replay
  precedes the new-model restriction, and GET recovery remains unchanged.
  Code preparation does not authorize public activation. The authenticated
  body contains `requestId` (saved UUIDv4) plus `video` (Core's typed request,
  including exact frames and a positive `max_cost_micro_usd`). Only the
  exact Distilled BF16/NVFP4 identities are admitted, with BF16 as the omitted
  model default. No precision relabeling or old-model fallback occurs. Core still owns cohort, recipe,
  worker, atomic reservation and source admission. The legacy `/api/jobs`
  path is unchanged. Director exposes one Generate workspace to all visitors;
  only authenticated server-eligible accounts may submit. Existing read-only
  recovery does not depend on fresh admission. Edit / Assemble cannot render.
  Owner/family replay precedes quoting. A live exact-frame, model, account and
  cost-ceiling quote is required, then the journal commits its independently
  computed intent and Core UUIDv4 key before one generation POST. HTTP errors
  remain recoverable, not proof of no charge. No background resubmission occurs;
  a crash before dispatch can remain unknown and needs operator resolution.
  `GET /api/videos/jobs/{id}` and `/api/videos/requests/{requestID}` retain
  authenticated GET-only recovery even with admission disabled. `videoReceipt`
  exposes the owner's validated Core receipt, never the service/user token or
  input media. Source-domain/storage qualification, upload-proxy limits, real
  funded acceptance and frontend selection gate any expansion. The private
  BF16 opening-image browser pilot passed; wider source controls and public
  video/x402 admission are not implied.
  Once video journal rows exist, rollback means disabling admission on a
  video-aware binary, keeping GET recovery. A legacy broker binary ignores the
  new metadata and may overwrite it during status polling; do not use one as
  the post-activation rollback target. Retain all rows and qualify the exact
  video-aware rollback/config path before consumer activation.
- `POST /api/videos/quote` shares the default-off video switch and authenticated
  ownership proof. Its bounded body accepts only the exact model, frames
  (BF16 candidate9..625; NVFP49..337, 8n+1) and24fps; it sends exact frames, never rounded seconds, to
  Core. Account/model/modality/frame/fps and positive live-price commitments
  must match. A valid insufficient-balance quote remains a 200 estimate for
  funding UX, while generation still requires sufficient balance and its
  ceiling. The quote route writes no job journal and submits no generation.
  The private Director clip client uses these quote helpers. Real funded
  BF16 acceptance passed; wider admission requires separate qualification.
- Authenticated `GET /api/videos/capabilities` is no-store and shows only
  exact online BF16/NVFP4 names/counts to an active pilot account. Outside,
  expired or disabled cohorts receive a closed empty view. No account list,
  token, private storage URL or raw upstream failure is exposed. Counts are
  operational inventory, not GPU/model-fidelity qualification or billing
  authority. Core's final admission and atomic hold remain mandatory.
- The separate default-off `GALLERY_DURABLE_VIDEO_SOURCES_ENABLED` admits
  BF16 audio/video sources, not appearance references or NVFP4. It requires
  durable video plus working Linux FFmpeg/ffprobe, bubblewrap and prlimit;
  startup fails if isolation does not execute. Authenticated bounded multipart
  `/api/videos/prepare-source` accepts one local file and exact window/geometry,
  normalizes without storing a job, and returns ephemeral inline sources.
  Sound is required; V2V retains the source soundtrack and uses contain fitting.
  Native billing/cleanup/capacity canaries and the Core source-path flags remain
  activation gates. Disabling sources must preserve all original GET recovery.
  Source admission independently defaults to `pilot`, with its own
  `GALLERY_DURABLE_VIDEO_SOURCES_PILOT_ACCOUNTS` and fixed
  `GALLERY_DURABLE_VIDEO_SOURCES_PILOT_UNTIL` (the same UUID/count/24h rules).
  Ordinary text video may remain public during this private source cohort.
  `GALLERY_DURABLE_VIDEO_SOURCES_ADMISSION_MODE=open` requires both source
  cohort fields cleared. Recheck source eligibility after preparation and
  quoting; existing replay precedes all new-source gates.
- `/api/models` preserves Core's recipe-derived generation modes when present;
  preset capabilities are a compatibility fallback, not authority to execute a workflow.
- Jobs, prompt enhancement, and credits require the session cookie. The server
  exchanges its server-derived namespaced local subject through a scoped service account and
  sends the resulting short-lived `X-Grid-User-Token`; request bodies never
  supply a Grid key. The `aipg-art` key requires `account.read`,
  `inference.submit`, `identity.exchange`, and `identity.assert`; it is bounded
  by Core service spending ceilings and must not carry
  `inference.service_submit`. Image, video, and 3D generation are all delegated
  to the authenticated canonical user. A service exchange whose Core
  `account_id` differs from the signed Gallery session fails closed before any
  credit read, quote, enhancement, or generation. Pending job status is
  owner-bound.
- `POST /api/credits/quote` maps the local catalog model and duration to Core's
  canonical quote endpoint. Job creation repeats that preflight for immediate
  insufficient-credit UX, but Core's atomic reservation remains authoritative
  against balance races.
  Credit summaries and quotes must also return the exact delegated canonical
  account ID. Missing or mismatched IDs fail closed with a bounded gateway
  error; job creation must not enqueue background generation in that case.
  This applies equally to Director first frames and video segments.
- **Durable image/video broker:** `gallery_pending_jobs` records the canonical
  owner, request ID/digest, Gallery job ID, expected output count and result.
  Paid submissions require this PostgreSQL journal. Preview-only local fallback
  remains in memory. Optional `POST /api/jobs` `requestId` is 16-64 URL-safe
  characters; an owner/request ID elects one dispatch, identical retries return
  the original job, and changed settings return 409. Replays precede catalog and
  credit preflight. `GET /api/jobs/requests/{requestID}` recovers the same
  owner-bound status without reposting a prompt or uploaded timeline; 404 is
  unknown, not proof of non-dispatch or a refund. New clients must persist their request handle before POST;
  older clients that lose the 202 response cannot recover its ID automatically.
- After restart or an uncertain transport outcome, owner-bound status polling
  reads Core `GET /v1/media/results?client_ref=<Gallery job ID>` using fresh
  delegated identity. It never submits generation again. Missing results remain
  uncertain; `closed_without_result` does not prove a refund. Completion is
  monotonic: late failures cannot overwrite a stored result. Core migration 0040
  and its result endpoint must be live before relying on restart recovery.
- Core's exact pre-dispatch admission rejection is persisted as `faulted`, so
  disabled Director timelines do not poll forever or trigger a recipe fallback.
  This narrow compatibility rule does not close existing uncertain rows or
  reinterpret generic 5xx/recovery 404 responses. Admission still belongs to Core.
- The journal contains no request prompt/body, timeline upload, or credentials.
  No journal pruning is implemented. `/auth/me` refreshes the service identity
  and verifies the session's old account against Core `/v1/account/ownership`
  before renewing its canonical cookie and migrating gallery items/favorites.
  Pending journal owners stay immutable. Request recovery and explicit replay
  consult the verified family; duplicate request IDs across merged owners are
  409 and require the original job ID. Status and receipt publishing may read
  proved retired owners without rewriting charge history. Never infer ownership
  from browser addresses/email. Core ownership API must deploy first; a 404 or
  outage fails closed, not into local-only identity. Live merge canaries remain
  a rollout requirement.
- Successful Core media responses persist `grid.job_id` as nullable
  `gallery_items.grid_job_id`; this receipt identifier is distinct from the
  Gallery's polling/publishing `job_id`.
- Standalone music belongs to `aipg.music`; this service intentionally exposes
  no ACE-Step or `/api/audio/jobs` surface. Director timeline audio remains
  embedded in video requests.
- Image/video generation uses the shared `aipg.MediaGenerationTimeout`
  deadline, currently 11 minutes so it remains beyond Core's 10-minute video
  ceiling. Keep the detached job context and HTTP client on that same constant.
- **Director timeline passthrough:** `CreateJobRequest.timelineData/localPrompts/segmentLengths/
  guideStrength` forward as `timeline/local_prompts/segment_lengths/guide_strength` on the grid
  request (the wire field is `timeline`, per the grid API guide). Validation: relay strings
  ≤16k chars; timeline ≤25MB and must be valid JSON (it's an opaque blob — media rides inline
  as base64 inside it, so no per-image checks are possible server-side).

## Work Guidance

- New endpoint → register in `app.Router()`, add the handler, wire auth + a rate limit if it
  mutates or hits the grid. Validate request structs.
- New config → add a field to `Config`, read it in `Load()`, document it in `.env.example`.
- New PostgreSQL shape → append an immutable numbered migration under
  `internal/gallery/migrations/`; never edit a migration after it has shipped.
- Anything that mints a JWT must set it via `setAuthCookie` (httpOnly), not return it in the body.

## Verification

- `TestInFlightJobSurvivesProcessCrash` runs separate real-router processes
  against disposable PostgreSQL and a local Core stand-in. It kills Gallery
  after Core receives the job, then verifies same-ID replay remains uncertain
  without redispatch and later persists the original recovered receipt. Both
  Google-only and wallet-only signed-session cases run; these fixtures do not
  prove a live OAuth/SIWE ceremony or kill any production service.
- `GOTOOLCHAIN=auto go test -race ./...`, `go build ./...`, and `go vet ./...`
  using the toolchain pinned in `go.mod`.

## Child DOX Index

- [internal/AGENTS.md](internal/AGENTS.md) — provider/domain packages (gallery, vaults, r2, auth, aipg, ai).
