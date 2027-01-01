# Architecture

## Deployment model

```
                        ┌──────────────── one clinic installation (cPanel or VPS) ────────────────┐
 Browser ── HTTPS ──▶   │  Next.js web (standalone)  ── /api/* rewrite ──▶  NestJS API  ──▶ MySQL 8 │
 (staff)                │  :3000                                         :4000          (clinic DB)│
                        │                                                 └──▶ STORAGE_DIR (files) │
                        └─────────────────────────────────────────────────────────────────────────┘
                                         │ licence key, installation ID, version, domain, technical status
                                         ▼  ◀── signed licence token, signed update manifest, package
                              Central licence server (provider; own database; never receives patient data)
```

- **Separate installation per clinic.** Each clinic has its own database, files, keys and URL. No multi-tenant data mixing.
- **Same origin.** The browser only talks to the web origin. Next.js proxies `/api/*` to the API (or Nginx routes `/api/` directly on a VPS), so session cookies stay first-party and no CORS is needed.
- **Shared-hosting friendly.** Prisma uses the pure-JavaScript MariaDB driver adapter (no native query engine), Argon2 uses prebuilt `@node-rs` binaries, and Next.js produces a self-contained `standalone` server.

## Monorepo

| Package | Role |
|---|---|
| `apps/api` | NestJS modular monolith. One module per business domain. |
| `apps/web` | Next.js App Router front-end. It is a client-rendered app shell; data comes from the API through TanStack Query. |
| `packages/shared` | **Single source of truth for contracts**: Zod schemas (validated in the browser *and* by the API), permission catalogue, roles, constants, Algerian helpers (phone normalisation to E.164, 58 wilayas). |
| `packages/database` | Prisma schema, SQL migrations, client factory, idempotent reference-data sync. |
| `packages/translations` | FR (source), AR and EN messages. AR and EN must have exactly the same keys as FR (enforced by the type checker and tests). |
| `packages/ui` | Accessible UI components (Radix-based, RTL-aware). |

## API (NestJS)

Request pipeline:

1. `helmet`, `cookie-parser`, trust-proxy setting.
2. **ThrottlerGuard**: 300 requests/min per IP globally; 10/min on login and password change.
3. **AuthGuard**:
   - Routes are private unless marked `@Public()`.
   - Resolves the session cookie: the SHA-256 of the token is looked up, then idle and absolute expiry are checked.
   - Loads the user's roles, effective permissions and branch scope **for every request**, so changes take effect immediately.
   - Unsafe methods require a matching `Origin`/`Referer` and a valid CSRF token.
   - Users with a pending forced password change can only reach the routes allowed in that state.
4. **PermissionsGuard**: `@RequirePermissions('users.create', …)`.
5. `StandardSchemaValidationPipe`: request bodies, queries and params are validated with the shared Zod schemas (`@Body({ schema })`).
6. `HttpExceptionFilter`: all errors are returned as `{ statusCode, code, message, issues? }`. `code` is a translation key (`errors.*`) shown by the front-end in the user's language. Prisma constraint errors are mapped to 409/404 responses.

Modules: `auth`, `setup`, `users`, `roles`, `settings`, `branches`, `audit`, `dashboard`, `reference`, `health`, and from Phase 2 `patients`, `practitioners`, `resources` (rooms and appointment types) and `appointments`, and from Phase 3 `communications` (WhatsApp client, settings and templates, message queue and worker, webhook, conversations, notifications).

Conventions:

- Services own business rules and run multi-step writes in Prisma transactions.
- Audit entries are written in the same transaction as the change they describe.
- Branch scoping: users with `allBranches = false` only see the branches assigned to them. The scope is combined with other filters using `AND`, never by object spread.

### Messaging (Phase 3)

```
appointment created / cancelled ─┐
reminder scan (every minute) ────┼─► messages (QUEUED) ─► worker claims (SENDING) ─► Graph API ─► SENT / FAILED / retry
manual template / free text ─────┘                                                   ▲
Meta webhook (signed) ─► statuses (DELIVERED, READ, failed) and inbound messages ─────┘─► notifications
```

- The worker runs in the API process (`MESSAGING_WORKER`); `pnpm messaging:run` performs the same pass from cron
  for hosts that suspend idle processes. Claims are atomic, so both can run.
- Before sending, an automatic message is checked again: appointment still at the same time (the `dedupe_key`
  contains the start time), status unchanged, consent still given. Otherwise it is cancelled, not sent.
- Temporary errors (HTTP 5xx/429, Meta throttling codes) are retried up to 3 attempts with growing delays.
  Messages stuck in `SENDING` for 10 minutes are marked failed as interrupted, never resent blindly.
- Free text is only allowed within 24 hours of the patient's last message, as required by WhatsApp; outside it,
  only approved templates can be sent.

### AI receptionist (Phase 4)

```
WhatsApp webhook ─► stored inbound message ─► (auto-reply on, no staff reply < 12 h, not handed off)
   voice note ─► Graph media download ─► /audio/transcriptions ─┐
   text ────────────────────────────────────────────────────────┴─► ReceptionistService
console (staff test) ───────────────────────────────────────────────►   │ pseudonymise history
                                                                         ▼
                                   OpenAI /chat/completions (tools, store:false) ◄─► tool execution in the API
                                                                         │   (slots, booking, cancellation, hand-off)
                                                                         ▼
                              ai_messages (local transcript) ─► WhatsApp text reply (ai_generated) or console
```

- `AiModule` depends on Appointments and Communications; `MessagingService` exposes an inbound hook that the AI module
  registers at start-up (no circular module dependency). Inbound processing is asynchronous so the webhook answers
  Meta immediately; messages from one number are processed in order.
- The tool loop runs at most 5 rounds; the last round has no tools, so the model must answer.
- Bookings reuse `AppointmentsService` (`createForAssistant` / `cancelForAssistant`): same validation, row locks and
  conflict checks as staff bookings, then the usual WhatsApp confirmation.
- Failures are never hidden: a provider error, an unsent reply or an untranscribable voice note hands the
  conversation to staff with the reason, and notifies them.

### Finance and reports (Phase 6)

- Money is handled as integer centimes in the API and the web (`@dentclinic/shared` `money.ts`), stored as
  `DECIMAL(12,2)` and converted at the database boundary only. No floating-point arithmetic on amounts.
- Invoice and receipt numbers come from the `sequences` table (`INSERT … ON DUPLICATE KEY UPDATE value = value + 1`)
  inside the issuing transaction: a rolled-back issue does not consume a number, so numbers have no gaps.
- Payments and cancellations lock the invoice row (`SELECT … FOR UPDATE`) and re-check the balance, so two
  simultaneous payments cannot exceed the total. `invoices.paid_amount` is updated in the same transaction.
- A closed cash day (`cash_closings`) is checked in the same transactions as cash payments, voids and cash expenses.
- `ReportsModule` computes every figure from the database on request (no stored aggregates). The dashboard reuses it.
  Sections are filtered by permission on the server; CSV exports reuse the same computations and the translations
  package for headers.
- PDFs are produced by the browser from print pages (`/print/...`), not by the server, so that Arabic text is shaped
  correctly without bundling fonts or a headless browser on shared hosting.

### Licensing, backups and updates (Phase 7)

- `modules/license`: `LicenseService` keeps the licence state in `system_state` (encrypted key, token, trial
  start, last check, refusal, update offer), evaluates it with the pure function `evaluateLicense`
  (UNCONFIGURED, TRIAL, ACTIVE, GRACE, READ_ONLY), and contacts the server every 12 hours. `LicenseGuard`
  (fourth global guard, after throttling, authentication and permissions) refuses unsafe requests in
  read-only mode or during maintenance, and checks `@RequiresFeature`; `@AllowReadOnly` / `@LicenseExempt`
  mark what stays available (sign-in, licence, backups, webhooks). Limits are checked in the users and
  branches services.
- `modules/backups`: logical SQL dump with the `mariadb` driver in one consistent-snapshot transaction, gzip
  streaming, restore statement by statement; nightly job claimed in the database.
- `modules/updates`: background job (download, verify, extract with `tar`, check migrations, back up, switch).
  `start.ts` finishes or rolls back an update at boot. The launcher `cpanel/app/app.cjs` (CommonJS, stable
  across versions) chooses `versions/<x.y.z>` from `current-version`, counts start attempts and switches back
  when the new version fails; `cpanel/server.cjs` (per version) serves web and API in one process.
- `apps/license-server`: Express 5, its own Prisma schema (admins, sessions, clinics, licences, installations,
  releases, audit), vanilla JS admin page served from the same origin. See [LICENSE_SERVER.md](LICENSE_SERVER.md)
  and [UPDATES.md](UPDATES.md).

## Web (Next.js)

- `(auth)` route group: `/login`, `/setup`, `/change-password`. `(app)` group: authenticated pages inside `AppShell`.
- `proxy.ts` redirects visitors without a session cookie to `/login`. This is only an optimisation; the API is the authority.
- The locale is stored in the `dc_locale` cookie and the user profile, and read on the server to render `<html lang dir>` without a flash. Arabic switches the whole layout to RTL (Radix `DirectionProvider`, logical CSS properties, mirrored charts).
- Navigation and actions are hidden when the user lacks the permission, and the API enforces the same rule.
- Forms use React Hook Form with the same Zod schemas as the API. Server validation issues are mapped back onto the fields.
- Formatting: dates DD/MM/YYYY in `Africa/Algiers`, amounts in DZD, phones displayed in the Algerian format.

## Data protection boundaries

- Patient data never leaves the clinic installation by default. Phase 2 stores patients and appointments locally only.
- WhatsApp (Phase 3, opt-in) sends the patient's phone number and administrative message text to Meta's Cloud API.
  Clinical fields are excluded by design (see SECURITY.md).
- The AI receptionist (Phase 4, opt-in) sends pseudonymised conversation text to the configured OpenAI-compatible API.
  Names, phone numbers, e-mails and long digit sequences are replaced before every call; medical records are never
  sent (see SECURITY.md).
- The licence server (Phase 7) only receives the licence key, installation ID, version, domain name and technical status. It issues Ed25519-signed licence tokens verified offline, with a grace period.

## Roadmap

| Phase | Scope |
|---|---|
| 1 ✅ | Foundation: auth, RBAC, settings, branches, audit, setup, dashboard, i18n |
| 2 ✅ | Patient CRM, practitioners, branches, rooms, appointment types, appointment calendar |
| 3 ✅ | WhatsApp, notifications, communication history |
| 4 ✅ | AI receptionist, AI provider integration, voice processing, scheduling tools (FR/AR/Darija) |
| 5 ✅ | Telephony, marketing, follow-up automation |
| 6 ✅ | Financial management (billing, payments: cash/CIB/EDAHABIA/CCP/transfer), analytics, reports |
| 7 ✅ | Licensing, installation packages, update mechanism, security testing, production deployment (1.0.0) |

Clinical records (dental chart, treatments, documents) are not assigned to a phase yet.
