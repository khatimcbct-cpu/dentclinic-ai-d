# Changelog

All notable changes to this project are documented here. Versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [1.0.1] — 2027-01-01 — Free and fast AI providers

### Added
- **AI provider choice** in Settings › AI receptionist: Groq (free tier, fastest, voice notes), Google Gemini
  (free tier), OpenRouter (free `:free` models), OpenAI, or any OpenAI-compatible API (e.g. Ollama on the
  server). Choosing a provider pre-fills the recommended models and shows where to create the key.
- **Load the model list** from the provider with the key being typed or the stored one
  (`POST /api/v1/ai/settings/models`; the key travels in the body and is never stored by this call).
- Database: `ai_config.provider` and `ai_config.base_url` (migration `20270101203636_ai_providers`).

### Changed
- Faster replies: answers limited to 400 tokens and the last 24 messages of the conversation sent as context.
- Only standard fields are sent to providers other than OpenAI (`max_tokens`; no `store` or
  `max_completion_tokens`), because some refuse unknown fields.
- The connection test reads the model list (`GET /models`), which every provider supports.
- Changing provider requires the new provider's key: a stored key is never sent to another provider.
- A custom address must use https (plain http only for localhost).

## [1.0.0] — 2027-01-01 — Phase 7: licensing, updates, backups, production

### Added
- **Licence server** (`apps/license-server`, separate package and database, operated by the provider):
  clinics, licences (lifetime with maintenance date, or subscription; options WhatsApp / AI / telephony /
  marketing; user, branch and installation limits), installations, versions and update packages, audit log;
  French admin page; Argon2id admin accounts, one-time setup code, strict CSP, rate limits.
  It never receives patient data. Package `dentclinic-license-server-X.Y.Z.tar.gz` (cPanel without terminal or VPS).
- **Licensing in each installation** (*Administration › Licence et mises à jour*, `system.license`):
  30-day trial, activation with a `DCL-…` key (stored encrypted), Ed25519-signed tokens verified offline,
  checks every 12 h, offline grace period (30 days by default), read-only mode instead of a lock-out
  (records stay readable and exportable), options and limits enforced by the API and hidden in the menu,
  banner for trial / offline / read-only / maintenance.
- **In-app updates** (`system.update`): signed manifest, download checked against size and SHA-256, migration
  compatibility check, maintenance mode, pre-update backup, atomic switch between `versions/`, restart, and
  **automatic rollback** (previous version + database restore) if the new version does not start.
  New launcher `cpanel/app/app.cjs` and `cpanel/server.cjs`; `cpanel/app/task.cjs` for cron.
- **Backups** (*Administration › Sauvegardes*, `system.backup`, restore `system.restore`): consistent SQL dump
  compressed (`.sql.gz`, importable in phpMyAdmin), created from the application without terminal,
  nightly automatic backup (7 kept), download after password confirmation, restore with password and
  confirmation after an automatic safety backup, all audited.
- Security test suite (headers, cookies, Argon2id, CSRF / origin, injection, append-only audit).
- Documentation: `UPDATES.md`, `LICENSE_SERVER.md`; VPS unit `infrastructure/vps/dentclinic.service`.

### Changed
- Version 1.0.0 for every package. The cron command becomes `node task.cjs` (see `LISEZ-MOI-CPANEL.txt`).
- `messaging-run` also takes the nightly backup when due.
- Dependency overrides fix advisories in development tooling (`pnpm audit`: no known vulnerabilities).
- `.gitignore`: only the root `/backups/` folder is ignored.

### Upgrade from 0.x
Manual, once (folder swap, see `documentation/UPDATES.md`); later versions install from the application.

## [0.6.0] — 2027-01-01 — Phase 6: finance, analytics and reports

### Added
- **Price list** (`/settings/treatments`, `finance.configure`): code, name, category, price; soft delete.
- **Invoices** (`/invoices`, `finance.view`, `finance.invoice`):
  - drafts that can be edited or deleted; lines from the price list or free text; line and overall discounts;
  - totals computed by the server in integer centimes and stored as `DECIMAL(12,2)`;
  - issuing assigns a gap-free number `F<year>-NNNNN` in the same transaction; an issued invoice no longer changes;
  - cancellation with a reason (`finance.void`), only once its payments are voided;
  - created from the patient file or from a completed appointment;
  - printable A4 invoice with the clinic's legal identifiers (browser “Save as PDF”, Arabic supported).
- **Payments** (`finance.payment`): full or partial; cash, CIB, Edahabia, CCP, bank transfer, cheque, other;
  receipts `R<year>-NNNNN`; the invoice row is locked, so over-payment and simultaneous double payments are refused;
  voiding with a reason (`finance.void`). `/payments` lists them with totals.
- **Expenses** (`/expenses`, `finance.expenses`): ten categories, supplier, method, reference; soft delete with a reason.
- **Cash register** (`/cash`, `finance.cash`): the day's movements and totals by method, expected vs counted cash,
  closing that locks the day's cash operations, reopening by a manager (`finance.void`), closing history.
- **Reports** (`/reports`, `reports.activity`, `reports.finance`, `reports.export`):
  - appointments (booked, completed, cancelled, no-shows, no-show rate, by source), new / first-visit / returning patients;
  - practitioner performance (visits, no-shows, patients, invoiced and collected);
  - finance: invoiced, collected, expenses, net, discounts, by method, by category, outstanding with aging;
  - marketing (campaign delivery and bookings within 30 days), calls (missed rate, median call-back time), AI receptionist;
  - day or month grouping, up to 366 days, branch filter, charts;
  - CSV exports (UTF-8 BOM; `;` and decimal comma in FR/AR), protected against formula injection and audited;
  - print/PDF view of the whole report.
- **Dashboard**: collected today, this month and in the period, outstanding, top practitioners (each by permission).
- Patient file billing card; “Invoice” action on completed appointments.
- Permissions `finance.view`, `finance.invoice`, `finance.payment`, `finance.void`, `finance.cash`,
  `finance.expenses`, `finance.configure`, `reports.activity`, `reports.finance`, `reports.export`, granted to the
  system roles on upgrade (receptionists: invoices, payments and cash register only).
- Audit actions for every financial change and export.

### Database
- Migration `20270101180000_phase6_finance`: `treatments`, `invoices`, `invoice_lines`, `payments`, `expenses`,
  `cash_closings`, with CHECK constraints on amounts.

### Notes
- No online payment integration: CIB/Edahabia card payments are recorded at the desk. An online provider can only be
  added later through an authorised Algerian payment provider.
- No credit notes yet: an issued invoice is corrected by cancelling it (after voiding its payments) and issuing a new one.
- Calls, campaigns and AI reports are clinic-wide (no branch dimension).

## [0.5.0] — 2027-01-01 — Phase 5: telephony, marketing and follow-up automation

### Added
- **Team tasks** (`/follow-ups`, permissions `followups.view`, `followups.manage`):
  - types: call back, follow-up, recall, missed appointment, other;
  - linked to a patient or to a bare phone number;
  - due date, assignee (notified with `TASK_ASSIGNED`), filters (mine, unassigned, overdue, today);
  - closing as done or cancelled, with an outcome; summary figures.
- **Automatic follow-ups** (`followups.configure`):
  - rules after a completed appointment (1–365 days, optionally per appointment type), after a no-show (0–60 days),
    or a recall after 30–1095 days without a visit or booking;
  - action: approved WhatsApp template (new purposes `FOLLOW_UP`, `NO_SHOW`, `RECALL`), a task, or WhatsApp with a
    task as fallback;
  - runs in the existing background pass (worker and `messaging-run` cron). Each appointment is handled once per
    rule. A new rule looks back at most 7 days. Patients who have already rebooked are skipped.
- **WhatsApp campaigns** (`/campaigns`, `marketing.view`, `marketing.manage`):
  - separate marketing consent on the patient file (requires WhatsApp consent);
  - segments on non-medical criteria only, with a live recipient count;
  - `MARKETING` templates limited to name and clinic variables;
  - launch freezes the list (≤ 5000), and messages go out 20 per pass after appointment messages;
  - consent is re-checked before each send; the campaign can be stopped; statistics (sent, delivered, read,
    failed);
  - a `STOP` reply removes the marketing consent and cancels pending campaign messages.
- **Calls** (`/calls`, `calls.view`, `calls.log`):
  - manual call log with an optional call-back task, and today's figures.
- **IP PBX integration** (`/settings/telephony`, `calls.configure`):
  - `POST /api/v1/telephony/events`, authenticated by HMAC-SHA256 signature (or Bearer) with a secret stored
    encrypted and shown once;
  - idempotent by call ID; patient matched only when unambiguous;
  - a missed call creates a call-back task and a `MISSED_CALL` notification; an answered outbound call closes the
    matching call-back tasks;
  - see `documentation/TELEPHONY.md`.
- Dashboard sections for tasks, calls and campaigns. Audit entries for every new action.
- Translations (FR/AR/EN) for all new screens, errors, permissions and notifications.

### Changed
- `message_templates` is no longer unique on purpose + language (several marketing templates can coexist). The API
  still allows one template per appointment/follow-up purpose and language.
- The background pass sends transactional messages before campaign messages, in separate batches.

### Database
- Migration `20270101100000_phase5_followups_marketing_telephony`:
  - new tables `follow_up_rules`, `follow_up_tasks`, `campaigns`, `call_logs`, `telephony_config`;
  - new columns `patients.marketing_consent_at`, `messages.campaign_id`, `messages.follow_up_rule_id`;
  - new enum values.
  - Applied automatically at start-up when `AUTO_MIGRATE` is on.

### Packaging and installation: added
- `install.sh` in the release package: a guided installer. It asks for the domain and the MySQL credentials,
  generates the encryption key and writes `.env` (mode 600). It then runs the migrations and prints the
  cPanel *Setup Node.js App* values and the cron line.
- `LISEZ-MOI-CPANEL.txt`: a short French cPanel guide included in the package, written for installs
  without a terminal.
- Install without a terminal. Fill four lines of `config.env` in cPanel's File Manager. The API then
  applies the production defaults, builds `DATABASE_URL`, generates the encryption key into
  `storage/encryption.key` and applies pending migrations at start-up (`AUTO_MIGRATE`). See
  ENVIRONMENT_VARIABLES.md.

### Packaging and installation: changed
- The release package drops from about 163 MB to about 24 MB.
  - A built-in migration runner (`api/dist/cli/migrate.js`, used by `migrate.sh`) replaces the bundled
    Prisma CLI (~370 MB). It uses the same `_prisma_migrations` table, checksums and advisory lock, so a
    database it migrates is seen as up to date by the Prisma CLI. The schema is identical to one built by
    `prisma migrate deploy`.
  - Unused query compilers for other databases, source maps, TypeScript and the musl sharp build are pruned.
- Single cPanel application (`cpanel/app/app.cjs`), now the recommended layout. One HTTP server sends
  `/api/*` to the API, mounted as a request handler (`api/dist/handler.js`), and the rest to Next.js. This
  avoids hosts that route `/api` to the root application. While the API cannot start, `/api/v1/health` explains
  the cause in plain French. `apps/api/src/start.ts` holds the start-up shared by `main.ts` and `handler.ts`.

### Packaging and installation: fixed
- API processes starting together (Passenger) no longer crash on duplicate reference data. The setup
  token stays the same across restarts and processes: the token file is the source of truth, created
  exclusively by the first process.

### Packaging and installation: changed (scripts)
- `migrate.sh` honours `NODE_BIN`, so it works without activating the cPanel Node.js environment.

## [0.4.0] — 2026-12-06 — Phase 4: AI receptionist

### Added
- Migration `20261206102711_phase4_ai_receptionist`: `ai_config` (single row), `ai_conversations`, `ai_messages`; `messages.ai_generated`; notification types `AI_HANDOFF` and `AI_BOOKED`.
- OpenAI-compatible client (`OPENAI_BASE_URL`, `AI_REQUEST_TIMEOUT`, `AI_MAX_AUDIO_MB`): chat completions with tools and `store: false`, model check for the connection test, audio transcription. Provider errors returned verbatim.
- Administration › Réceptionniste IA: API key (AES-256-GCM, never returned), chat and transcription models, assistant name, practical information, switches (WhatsApp auto-reply, voice notes, booking, cancellation), limits, mandatory data-processing acknowledgement, connection test, data-protection summary.
- Receptionist engine: multilingual system prompt (FR, AR, Darija, EN) without medical advice, pseudonymised history, tool loop (max. 5 rounds) with `list_services`, `find_available_slots`, `list_upcoming_appointments`, `book_appointment`, `cancel_appointment`, `transfer_to_staff`, all executed and validated by the API. Full transcript and token usage stored locally.
- Availability calculator (opening hours, practitioner and patient conflicts, 1-hour lead time, 14-day window) and assistant bookings/cancellations through `AppointmentsService` (same locks and conflict checks), followed by the usual WhatsApp confirmation.
- WhatsApp auto-reply: per-number ordered processing, silence for 12 h after a staff reply, conversations resumed within 24 h, hand-off on provider error, unsent reply or limit; voice notes downloaded from the Graph API, transcribed, then answered (audio not stored).
- Console `/ai-receptionist`: conversations filtered by channel and status, transcripts with tool steps, test as an unknown caller or as a patient, microphone dictation (`Permissions-Policy: microphone=(self)`), resume and close. AI replies marked in the communications inbox and counted as replies.
- Notifications for hand-offs and AI bookings; dashboard section (conversations, replies, bookings, hand-offs).
- 3 permissions: `ai.view`, `ai.console`, `ai.configure`, granted to the matching system roles on upgrade. 8 audit actions (`ai.*`).
- Tests: pseudonymisation and settings schema unit tests, availability unit tests, 21 end-to-end tests against a local fake OpenAI/Graph server (settings and secrets, connection test, pseudonymisation of the request, tool-based booking and refusals, cancellation, hand-off and resume, provider errors, limits, transcription upload, WhatsApp auto-reply, voice notes, staff silence, permissions, dashboard).

### Changed
- `AppError` exposes its `code`. The `api()` web helper accepts `FormData`.
- The dashboard module list marks the AI receptionist as available.

## [0.3.0] — 2026-12-06 — Phase 3: WhatsApp, notifications and communication history

### Added
- Migration `20261206093608_phase3_communications`: `whatsapp_config` (single row), `message_templates`, `messages`, `notifications`.
- WhatsApp Business Platform integration through Meta's Cloud API (`WHATSAPP_GRAPH_URL`): template and text sending, connection test that reads the phone number with the stored credentials, provider errors stored verbatim. Off by default.
- Administration › WhatsApp: credentials (access token and app secret encrypted with AES-256-GCM, never returned), automation switches, webhook URL and verify token with copy and regeneration, template management mapped to Meta's `{{n}}` placeholders.
- Automatic messages: confirmation on booking, reminder N hours before (2–72, default 24; skipped when the confirmation was just sent), cancellation notice. Consent, phone and active template required; content restricted to administrative variables.
- Message queue in the `messages` table with an in-process worker (`MESSAGING_WORKER`) and the `pnpm messaging:run` CLI for cron; atomic claims, re-check before sending (rescheduled, cancelled, consent withdrawn → cancelled), retries for temporary errors, interrupted sends reported instead of resent.
- Webhook `/api/v1/webhooks/whatsapp`: verify-token handshake, HMAC-SHA256 signature check on the raw body, delivery/read/failed statuses (never backwards), inbound messages matched to patients by phone, guardian or secondary phone, duplicates ignored.
- Communications inbox (`/communications`): conversations with search, unread counts, thread with receipts, free text within the 24-hour window, template dialog, contact log (phone, in person, other). Communication card on the patient record; WhatsApp button in the appointment details.
- Notifications (new message, failed send) with a header bell, unread badge and polling.
- Dashboard: WhatsApp messages sent, delivered, read, received and failed over the period.
- 3 permissions: `communications.view`, `communications.send`, `communications.configure`, granted to the matching system roles on upgrade. Audit actions for settings, tests, templates, sent messages and logged contacts.
- Nginx: `/api/v1/webhooks/` served without the per-IP rate limit.
- Tests: signature and schema unit tests, 20 end-to-end tests against a local fake Graph API (secrets, connection test, templates, consent, reminders, reschedule, cancellation, retries and failures, webhook verification and signatures, inbound matching, 24-hour window, permissions, dashboard).

### Changed
- Conversation search accepts local phone formats (`0770 …`).
- The dashboard module list marks WhatsApp as available.

## [0.2.0] — 2026-12-06 — Phase 2: Patients and scheduling

### Added
- Migration `20261206082613_phase2_patients_scheduling`: `sequences`, `patients`, `practitioners`, `practitioner_branches`, `rooms`, `appointment_types`, `appointments`, with CHECK constraints on appointment times and duration.
- Patient CRM (API and screens): gap-free file numbers `P-000001`, Latin and Arabic names, guardian, CNAS/CASNOS/military/private coverage, CRM source and referrer, dated consents (Law 18-07 notice, SMS, WhatsApp), duplicate warning before creation, archive (cancels future appointments) and restore, statistics and appointment history. Opening a record is audited.
- Practitioners with specialty, calendar colour, branches and optional link to a user account.
- Rooms / chairs per branch (managed from the Branches page) and appointment types with default duration and colour.
- Appointment calendar: day, week and list views, booking from a free slot, opening hours shading, current-time line, status workflow (confirm, arrive, start, complete, cancel with reason, no-show), editing with rescheduling rules.
- Conflict detection on practitioner, room and patient under row locks (`READ COMMITTED`), verified with simultaneous requests.
- Dashboard: active and new patients, today's appointments and remaining ones, appointments per day chart, today's agenda.
- 10 new permissions (`patients.*`, `practitioners.*`, `appointments.*`) granted to the matching system roles on upgrade.
- `GET /settings/schedule` for the calendar; Africa/Algiers date and time helpers shared by API and web.
- New "Clinic" navigation section; FR, AR and EN translations for every new screen and error.
- Tests: schema and time helper unit tests, calendar layout tests, 22 scheduling end-to-end tests (concurrency, conflicts, lifecycle, branch scoping, dashboard).

### Changed
- Roadmap aligned with the project plan: Phase 3 WhatsApp and notifications, Phase 4 AI receptionist, Phase 5 telephony and marketing, Phase 6 finance and analytics, Phase 7 licensing and production deployment.

## [0.1.0] — 2026-12-05 — Phase 1: Foundation

### Added
- pnpm monorepo with `apps/api` (NestJS 12), `apps/web` (Next.js 16) and packages `database`, `shared`, `translations` and `ui`.
- MySQL 8 schema and migrations `20261205145433_init_phase1_foundation` and `20261205150000_clinic_settings_singleton`: clinic settings, system state, wilayas, communes, branches, users, roles, permissions, sessions and audit logs.
- Reference data synchronised at start-up: 58 wilayas, 13 permissions, 7 system roles.
- First-run setup wizard protected by a one-time token, plus the `pnpm setup:admin` CLI.
- Authentication: Argon2id passwords, server-side sessions in HttpOnly cookies, CSRF double-submit token, Origin check, lockout after 5 failures, idle and absolute session timeouts, forced password change, session list and revocation.
- Role-based access control with a configurable permission matrix, custom roles, anti-escalation rules and branch scoping.
- User, role, branch, clinic settings and audit log management screens.
- Dashboard with real metrics and a login activity chart over a selectable period.
- French, Arabic (RTL) and English interface; light and dark themes.
- Swagger documentation at `/api/docs`.
- Deployment assets: Nginx and systemd (VPS), Passenger startup files (cPanel), backup and restore scripts.
- Unit tests (shared, translations, API, web) and API end-to-end tests.

### Planned
- See the roadmap in `documentation/ARCHITECTURE.md`.
