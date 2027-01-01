# Database

MySQL 8.0+ (MariaDB 10.6+ also works with the driver adapter), charset `utf8mb4`, collation
`utf8mb4_unicode_ci`. The schema is defined in `packages/database/prisma/schema.prisma` and applied
with versioned SQL migrations in `packages/database/prisma/migrations`.

## Conventions

- Tables and columns use `snake_case`; Prisma models use `PascalCase`.
- Primary keys are UUIDv7 stored as `CHAR(36)`: time-ordered, so they index well, and safe to expose. Reference tables use natural keys (wilaya code, permission key).
- Timestamps are stored in UTC (`DATETIME(3)`) and displayed in `Africa/Algiers`.
- Business records are soft-deleted (`deleted_at`) or deactivated (`is_active`) rather than removed, which keeps the audit trail intact.
- Phone numbers are stored in E.164 form (`+213…`).

## Tables (Phase 1)

| Table | Purpose |
|---|---|
| `clinic_settings` | Single row (`id = 1`, enforced by a CHECK constraint): installation ID, clinic identity, NIF/NIS/RC/AI, wilaya, locale, timezone, currency, working hours (JSON), default appointment length, session idle timeout, setup completion time. |
| `system_state` | Key/value installation state (setup token hash; licence and backup state, see Phase 7). |
| `wilayas` | 58 wilayas (code, FR and AR names), synchronised at start-up. |
| `communes` | Communes per wilaya. The table exists but is **not populated yet** (see below). |
| `branches` | Clinic sites: name, code, phone, address, wilaya, main flag, active flag, soft delete. |
| `users` | Staff accounts: email (unique), names, phone, Argon2id hash, locale, active flag, `all_branches`, forced password change, failed-login counter, lock time, last login. |
| `roles` | System roles (`SUPER_ADMIN`, `CLINIC_ADMIN`, `BRANCH_MANAGER`, `DENTIST`, `RECEPTIONIST`, `ACCOUNTANT`, `MARKETING_MANAGER`) and custom roles. |
| `permissions` | Permission catalogue (`users.create`, …), synchronised from `packages/shared`. |
| `role_permissions` | Role ↔ permission. |
| `user_roles` | User ↔ role. |
| `user_branches` | User ↔ branch (used when `all_branches = 0`). |
| `sessions` | Server-side sessions: SHA-256 of the session token and of the CSRF token, IP, user agent, last activity, expiry, revocation. |
| `audit_logs` | Who did what, when, from where: action, entity, entity ID, metadata JSON, IP, user agent. |

## Tables (Phase 2)

| Table | Purpose |
|---|---|
| `sequences` | Named counters, incremented under a row lock (`SELECT … FOR UPDATE`). `patient` generates file numbers `P-000001`, `P-000002`, … without gaps or duplicates. |
| `patients` | Administrative patient record (clinic-wide, not per branch): file number (unique), names in Latin and Arabic script, sex, date of birth (`DATE`), phones, e-mail, wilaya, commune, address, preferred language, coverage (`NONE`/`CNAS`/`CASNOS`/`MILITARY`/`PRIVATE`/`OTHER`) and insured number, guardian, CRM source, referrer, administrative notes, primary branch, consent dates (`sms_consent_at`, `whatsapp_consent_at`, `privacy_notice_at`), `archived_at`, `created_by_id`. Indexed on names, phone and guardian phone. **No clinical data** is stored here. |
| `practitioners` | Dentists and specialists who receive appointments: names, specialty, phone, e-mail, calendar colour, optional link to a user account (`user_id`, unique), active flag, soft delete. |
| `practitioner_branches` | Practitioner ↔ branch where they work. |
| `rooms` | Treatment rooms / chairs of a branch, active flag, soft delete. |
| `appointment_types` | Visit reasons with a default duration (5–480 min, multiple of 5) and colour. |
| `appointments` | Branch, patient, practitioner, optional room and type, `start_at` / `end_at` (UTC), status (`SCHEDULED`, `CONFIRMED`, `ARRIVED`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED`, `NO_SHOW`), source (`FRONT_DESK`, `PHONE`, `WHATSAPP`, `AI_RECEPTIONIST`, `ONLINE`), reason, notes, cancellation reason, `status_changed_at`, `created_by_id`. CHECK constraints: `end_at > start_at`, and a duration from 5 to 480 minutes. Indexed by practitioner, room, patient and branch with `start_at`. |

### Double-booking protection

Bookings run in a `READ COMMITTED` transaction that first locks the practitioner, room and patient rows
(`SELECT … FOR UPDATE`, always in that order, so two bookings cannot deadlock), then looks for an
overlapping appointment in a blocking status (all except `CANCELLED` and `NO_SHOW`). Two receptionists booking
the same slot at the same moment are therefore serialised: one succeeds, the other gets
`409 errors.appointmentConflict`. `REPEATABLE READ` is deliberately not used here: its snapshot hides the
row committed by the concurrent transaction. This is covered by an end-to-end test that fires
simultaneous requests.

## Tables (Phase 3)

| Table | Purpose |
|---|---|
| `whatsapp_config` | Single row (`CHECK (id = 1)`): enabled flag, phone number ID, WhatsApp Business account ID, displayed number, **encrypted** access token, app secret and webhook verify token (`*_enc`, AES-256-GCM with `APP_ENCRYPTION_KEY`), automation switches (confirmation, reminder and delay in hours, cancellation), result of the last connection test. |
| `message_templates` | Templates approved in WhatsApp Manager: purpose (`APPOINTMENT_CONFIRMATION`, `APPOINTMENT_REMINDER`, `APPOINTMENT_CANCELLATION`), patient language, Meta template name and language code, body with `{{n}}` placeholders, `variables` (JSON array), active flag. Unique on purpose + language. |
| `messages` | Communication history: WhatsApp messages (outbound and inbound) and logged contacts (phone, in person, other). Patient (nullable for unknown numbers), appointment, template, channel, direction, purpose, status (`QUEUED`, `SENDING`, `SENT`, `DELIVERED`, `READ`, `FAILED`, `CANCELLED`, `RECEIVED`, `LOGGED`), phone, rendered body, template parameters (JSON), Meta message ID (unique), error code and message, attempts, `dedupe_key` (unique, prevents sending the same automatic message twice), `scheduled_at`, sent/delivered/read/failed times, author. |
| `notifications` | Per-user notifications (`MESSAGE_RECEIVED`, `MESSAGE_FAILED`) with parameters, link and read time; deleted with the user. |

The sending queue is the `messages` table itself: a worker claims a `QUEUED` row with a conditional update
(`QUEUED → SENDING`), so several processes (worker and cron CLI) never send the same message twice.

## Tables (Phase 4)

| Table | Purpose |
|---|---|
| `ai_config` | Single row (`CHECK (id = 1)`): enabled flag, **encrypted** OpenAI API key (`api_key_enc`, AES-256-GCM, associated data `ai.api_key`), chat and transcription model IDs, assistant name, practical information written by the clinic, switches (WhatsApp auto-reply, voice-note transcription, booking, cancellation), limits (replies per conversation, replies per day), data-processing acknowledgement (date and user, required to enable), result of the last connection test. |
| `ai_conversations` | One conversation of the assistant: channel (`WHATSAPP` or `CONSOLE`), status (`ACTIVE`, `HANDED_OFF`, `CLOSED`), patient (nullable, `SET NULL` on deletion), phone, hand-off reason, reply counter, prompt and completion token totals, staff member for console tests, last activity. |
| `ai_messages` | Full local transcript: role (`USER`, `ASSISTANT`, `TOOL`), content as written (unredacted, stored locally only), tool name, call ID, arguments and requested calls (JSON), token usage per provider call. Deleted with the conversation. |

`messages.ai_generated` marks WhatsApp replies written by the assistant (no staff author); the inbox counts them as
replies. `notifications.type` gains `AI_HANDOFF` and `AI_BOOKED`. Appointments booked by the assistant use the
existing source `AI_RECEPTIONIST`; those booked from WhatsApp have no `created_by_id`, console tests carry the
tester's ID.

## Tables (Phase 5)

| Table | Purpose |
|---|---|
| `follow_up_rules` | Automatic follow-ups: name, trigger (`AFTER_COMPLETED`, `NO_SHOW`, `RECALL`), delay in days, optional appointment type, action (`WHATSAPP`, `TASK`, `WHATSAPP_OR_TASK`), active flag, author. |
| `follow_up_tasks` | Team to-do items: type (`CALL_BACK`, `FOLLOW_UP`, `RECALL`, `NO_SHOW`, `OTHER`), status (`OPEN`, `DONE`, `CANCELLED`), title, patient and/or phone, appointment, rule, call, due date, assignee, outcome, closing user and time. `dedupe_key` (unique) prevents duplicates from rules and missed calls. |
| `campaigns` | WhatsApp marketing campaigns: name, `MARKETING` template, segment (JSON, non-medical criteria only), status (`DRAFT`, `SENDING`, `COMPLETED`, `CANCELLED`), scheduled/start/finish times, recipient count, author. |
| `call_logs` | Calls: direction, status (`ANSWERED`, `MISSED`, `BUSY`, `FAILED`, `VOICEMAIL`), source (`MANUAL`, `PBX`), normalised phone, patient (only when unambiguous), start, duration, extension, note, PBX call ID (unique, makes events idempotent), staff member. |
| `telephony_config` | Single row: enabled flag, **encrypted** webhook secret (`webhook_secret_enc`, associated data `telephony.webhook_secret`), missed-call task switch, last event time. |

Other changes: `patients.marketing_consent_at` (separate from WhatsApp consent, cleared by a `STOP` reply);
`messages.campaign_id` and `messages.follow_up_rule_id` (`SET NULL`); message purposes `FOLLOW_UP`, `RECALL`,
`NO_SHOW`, `MARKETING`; notification types `MISSED_CALL`, `TASK_ASSIGNED`. `message_templates` is no longer unique
on purpose + language, because several `MARKETING` templates can coexist; the API still enforces one active template
per appointment/follow-up purpose and language.

## Tables (Phase 6)

Amounts are `DECIMAL(12,2)` (dinars, no floating point). CHECK constraints reject negative amounts, a paid amount
above the total, a quantity ≤ 0 and a zero payment or expense.

| Table | Purpose |
|---|---|
| `treatments` | Price list: optional unique code, name, category, price, active flag, soft delete. |
| `invoices` | Status (`DRAFT`, `ISSUED`, `CANCELLED`), number `F<year>-NNNNN` (unique, assigned on issue from `sequences` in the same transaction, so numbers have no gaps), patient, branch, optional practitioner and appointment, issue and due dates, subtotal, discount, total, `paid_amount` (kept in step with payments), notes, who created, issued and cancelled it, and why. |
| `invoice_lines` | Position, description, quantity, unit price, discount, total, optional treatment (`SET NULL`); deleted with the draft. |
| `payments` | Receipt number `R<year>-NNNNN`, invoice (`RESTRICT`), patient, branch, amount, method (`CASH`, `CIB`, `EDAHABIA`, `CCP`, `BANK_TRANSFER`, `CHEQUE`, `OTHER`), reference, date, receiver, void date, user and reason (payments are voided, never deleted). |
| `expenses` | Branch, category, description, supplier, amount, method, reference, date, author; soft delete with user and reason. |
| `cash_closings` | One per branch and day (`UNIQUE (branch_id, date)`): opening float, cash in, cash out, expected, counted, difference, note, who closed it and when. |

Every creation, change, issue, cancellation, payment, void, closing, reopening and export is written to `audit_logs`.

## Phase 7 (no migration in the clinic database)

Licensing and backups store their state in `system_state`:

| Key | Content |
|---|---|
| `license.key` | licence key, encrypted (AES-256-GCM) |
| `license.token` | last signed licence token |
| `license.trialStartedAt` | start of the 30-day trial |
| `license.blocked` | refusal code from the server (read-only until a valid check) |
| `license.lastCheckAt`, `license.lastSuccessAt`, `license.lastError` | last contacts |
| `license.update` | signed update offer (manifest and signature) |
| `backup.autoDaily`, `backup.lastAutoAt`, `backup.lastError` | automatic backup |

Update state lives in files (`storage/update/state.json`, `history.json`), because it must survive a database
restore. New permissions `system.license`, `system.backup` (Clinic administrator), `system.restore`,
`system.update` (no role by default; Super Administrator has all) are added by the reference-data sync at start-up.

### Licence server database

Separate schema `apps/license-server/prisma/schema.prisma`, separate database (`LICENSE_DATABASE_URL`), migration
`20270101192802_license_server_init`: `admins`, `admin_sessions` (hashed tokens), `clinics`, `licenses` (key hash,
last four characters, plan, status, options JSON, limits, dates), `installations` (installation ID, domain,
version, technical status, first/last seen), `releases` (version, file, SHA-256, size, signed manifest),
`audit_logs`, `system_state`. CHECK constraints guard plans, statuses and limits. No health data.

## Migrations

| Migration | Content |
|---|---|
| `20261205145433_init_phase1_foundation` | All Phase 1 tables, indexes and foreign keys |
| `20261205150000_clinic_settings_singleton` | `CHECK (id = 1)` on `clinic_settings` |
| `20261206082613_phase2_patients_scheduling` | Patients, sequences, practitioners, rooms, appointment types, appointments, their indexes, foreign keys and CHECK constraints |
| `20261206093608_phase3_communications` | `whatsapp_config` (with `CHECK (id = 1)`), `message_templates`, `messages`, `notifications` |
| `20261206102711_phase4_ai_receptionist` | AI receptionist configuration, conversations and turns |
| `20270101100000_phase5_followups_marketing_telephony` | Follow-up rules and tasks, campaigns, call log, telephony configuration |
| `20270101180000_phase6_finance` | Treatments, invoices, invoice lines, payments, expenses, cash closings, with CHECK constraints |

Commands:

```bash
pnpm db:migrate        # apply pending migrations (production-safe: prisma migrate deploy)
```

Release packages do not include the Prisma CLI. `migrate.sh` runs `api/dist/cli/migrate.js`
(`packages/database/src/migrate.ts`), which applies the same SQL files and records them in the same
`_prisma_migrations` table, with the same SHA-256 checksums and `prisma_migrate` lock. The two tools are
interchangeable on one database.

```bash
pnpm db:status         # list applied / pending migrations
pnpm db:migrate:dev    # development only: create a new migration from schema changes (needs SHADOW_DATABASE_URL)
pnpm db:generate       # regenerate the Prisma client
```

Rules:

- Never edit an applied migration; add a new one.
- Never run `prisma migrate reset` or `db push` against a clinic database.
- Back up before upgrading (see `BACKUP_RESTORE.md`).

## Reference data

At every API start-up, `syncReferenceData()` idempotently upserts the wilayas, the permission catalogue,
the seven system roles and the named sequences (starting at 0). Default role permissions are only granted when a permission or role is
**new**, so changes a clinic makes to its roles are preserved across upgrades. `pnpm db:seed` runs the same sync.
**No user account is ever seeded**: the first administrator is created through the setup procedure.

### Communes

The `communes` table is ready, but no official dataset is bundled yet. Communes are currently entered
as free text in addresses. Importing the official list (1,541 communes) is planned once a verified
source is selected. Unverified data will not be shipped.

## Creating the database

```sql
CREATE DATABASE dentclinic CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'dentclinic'@'localhost' IDENTIFIED BY 'a-long-random-password';
GRANT ALL PRIVILEGES ON dentclinic.* TO 'dentclinic'@'localhost';
```

On cPanel, use *MySQL® Databases* (cPanel prefixes the names, e.g. `cpuser_dentclinic`) and grant *All Privileges*.
