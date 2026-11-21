# Dar — Bilingual Real Estate Platform (ar RTL / en LTR)

Modular monolith (NestJS) + Next.js + PostgreSQL/PostGIS + Elasticsearch + Redis + S3 (SeaweedFS).
Arabic is the default locale; every URL is `/ar/...` or `/en/...`. Default currency: LYD.

## Layout

```
apps/web        Next.js 15 + next-intl (RTL/LTR, localized slugs, Intl formatting)
apps/api        NestJS gateway: locale resolution, localized error codes, listings module
packages/i18n   single source of truth: locales/{ar,en}/*.json, LocalizedText, resolveLocale, formatPrice
packages/db     SQL-first migrations (migrations/*.sql) + typed Drizzle mirror (src/schema.ts) + seed
packages/search ES query builder (cross-language), reindex + query CLIs
infra/          docker-compose, ES index template (ar/en analyzers), Postgres extensions, S3 keys (SeaweedFS)
```

## Run it

```powershell
Copy-Item .env.example .env
pnpm install
pnpm infra:up          # postgres:5433, redis:6379, elasticsearch:9200, s3:9000
pnpm db:migrate
pnpm db:seed
pnpm search:reindex
pnpm dev               # api :4000, web :3000
```

Try: `pnpm search:query "شقه بحريه" ar` · `curl -H "Accept-Language: en" localhost:4000/v1/listings/nope`

## Bilingual rules (enforced, not conventions)

| Rule | Where it's enforced |
|---|---|
| Every bilingual `{ar, en}` value is named `*_i18n` (SQL) / `*I18n` (TS & JSON); plain names (`title`, `city`) are already resolved to one language | `packages/db` schema + API DTOs |
| Titles/descriptions must have both `ar` and `en` | Postgres `localized_text` domain |
| People's names need at least one language (`full_name_i18n`); a typed name is filed by its script | Postgres `localized_name` domain + `withText()` |
| Machine-translated text can't be published until reviewed | `published_requires_human_review` CHECK |
| No double bookings | `bookings_no_overlap` EXCLUDE constraint |
| API never returns prose errors — only codes, localized at the edge | `I18nExceptionFilter` + `packages/i18n/locales/*/errors.json` |
| Only logical CSS (`ms-`, `ps-`, `start-`, `text-start`) | `pnpm lint:rtl` |
| Every listing change reaches search & cache | `properties_outbox` trigger → `outbox` table |

## Auth (Phase 1)

| Endpoint | Access |
|---|---|
| `POST /v1/auth/register` · `login` · `refresh` · `logout` | public |
| `GET/PATCH /v1/users/me` (PATCH returns a fresh access token) | signed in |
| `GET /v1/agent/listings` (own listings, every status) | agent, admin |
| `GET /v1/admin/users` | admin |

- **Secure by default:** every route needs a token unless marked `@Public()`; `@Roles(...)` adds RBAC.
- **Tokens:** 15-min HS256 access JWT (`sub`, `role`, `locale`) + opaque 30-day refresh token, stored as a SHA-256 hash,
  rotated on each use. Replaying a rotated token after a 30s grace window revokes the whole session family.
  Logout is final (no grace).
- **Passwords:** argon2id; same error + timing for unknown email vs wrong password.
- **Locale priority:** `?lang` / `X-Locale` (explicit) → user's `preferred_locale` → `Accept-Language` → `ar`.
  The web sends the URL locale as `X-Locale`; mobile clients can omit it and get the saved preference.
- **Web:** httpOnly cookies `dar_at` / `dar_rt`; middleware silently refreshes and redirects back to the same URL.
- **Tests:** `pnpm --filter @realestate/api test:e2e` (API must be running; ~35s, includes a real 31s grace-window test).

## Listings & media (Phase 2)

```
draft ──submit──▶ pending_review ──approve──▶ published
  ▲                     │                        │
  └──────reject─────────┘   text edit ───────────┘ (back to review)
any ──archive──▶ archived
```

| Endpoint | Access |
|---|---|
| `GET/POST /v1/agent/listings`, `GET/PATCH /v1/agent/listings/:id` | agent (own), admin (any) |
| `POST …/:id/submit` · `…/:id/archive` | agent (own), admin |
| `POST …/:id/media/uploads` → presigned PUT · `POST …/:id/media` (confirm) · `PUT …/media/order` · `DELETE …/media/:mediaId` | agent (own), admin |
| `GET /v1/admin/listings?status=pending_review` · `POST …/:id/approve` · `…/:id/reject {note}` | admin |
| `GET /v1/listings/lookups` (localized cities & amenities) | public |

- **Bilingual input:** each text field is entered in both languages side by side. Leave one empty and tick
  auto-translate → it's filled and flagged `machine`; **approval is blocked** (API + DB CHECK) until a person
  ticks "I reviewed the {lang} text".
- **Machine translation:** `TRANSLATION_PROVIDER=stub` (default — copies text with an `[ar→en]` marker, no network)
  or `claude` (Anthropic SDK, `claude-opus-5-5` at low effort, refusal fallback enabled; billed per call).
- **Slugs** follow the title until first publication, then stay stable. Arabic slugs keep Arabic letters.
- **Photos:** browser → S3 directly via a 10-minute presigned PUT; the API then verifies size (≤10 MB) and the
  *real* type from magic bytes (JPEG/PNG/WebP/AVIF) and deletes anything else. Max 20 per listing; first = cover.
  For production, restrict the bucket's CORS to the site origin and add an orphan-upload cleanup job.
- **Tests:** `pnpm --filter @realestate/api test:e2e` runs auth + listings + media (43 tests).

## Phases

0. **Foundation** ✅ monorepo, infra, schema, i18n plumbing, RTL shell
1. **Identity** ✅ JWT access/refresh rotation, RBAC guards (admin/buyer/agent), `preferred_locale` in locale resolution, sign-in/register/account pages
2. **Listings & media** ✅ bilingual editor, machine-translation assist + review, moderation queue, S3 presigned uploads
3. **Search** — API search endpoint, outbox consumer, Redis cache `search:v1:{locale}:…`, facets, geo
4. **Bookings & payments** — state machine, escrow ledger, bilingual receipt snapshots
5. **Dashboards & hardening** — buyer/agent/admin dashboards, rate limits, observability
6. **Mobile** — React Native/Expo sharing `packages/i18n` and the API contracts
