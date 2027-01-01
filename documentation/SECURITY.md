# Security

DentClinic AI DZ will process health data, which is a sensitive category under Algerian **Law 18-07** on the
protection of personal data (as amended by **Law 25-11**), supervised by the **ANPDP**. Phase 1 builds
the technical foundation. Each clinic remains the data controller and must carry out its own legal
formalities (declaration or authorisation with the ANPDP, patient information, a processing register,
hosting choices).

> This document describes technical measures. It is not legal advice; confirm obligations with a qualified adviser.

## Data residency and minimisation

- **One installation per clinic.** Data stays in the clinic's own database and storage, and nothing is sent to the software provider.
- The future licence server (Phase 7) will only receive the installation ID, licence key, software version and technical status, **never** patient data.
- Future AI features (Phase 4) will be disabled by default. They will require explicit configuration by the clinic, and will minimise and pseudonymise data before any call to an external provider.
- No analytics, trackers or third-party scripts in the front-end. The CSP restricts everything to `'self'`.

## Authentication

| Measure | Implementation |
|---|---|
| Password hashing | **Argon2id** (`m=19456 KiB, t=2, p=1`, OWASP baseline) via `@node-rs/argon2`. Hashes are never returned by the API. |
| Password policy | ≥ 10 characters with at least one letter and one digit, max 128. A forced change applies to temporary passwords (new users and resets). |
| Sessions | 256-bit random token in an **HttpOnly, SameSite=Lax** cookie (`Secure` in production). Only its **SHA-256** is stored, so a database leak does not reveal usable sessions. |
| Timeouts | Idle timeout (clinic setting, default 60 min) and absolute lifetime (`SESSION_MAX_HOURS`, default 12 h). |
| Revocation | Logout, password change (other sessions), password reset, deactivation, and per-session revocation from the profile. |
| Brute force | Lockout for 15 minutes after 5 consecutive failures. Rate limits: 10 logins/min/IP, 300 requests/min/IP, plus Nginx `limit_req` on a VPS. |
| Enumeration | Unknown e-mails get the same error, and a dummy Argon2 verification equalises the timing. |
| CSRF | Double-submit token (`dc_csrf` cookie + `X-CSRF-Token` header), bound to the session hash, plus an `Origin`/`Referer` check against `APP_URL` on every state-changing request. |
| First administrator | No default account. A one-time setup token (hash stored, file mode 600) or shell access (`pnpm setup:admin`) is required. Setup is transactional and can only happen once (a database CHECK constraint enforces this). |

## Authorisation

- Role-based permissions are checked **server-side on every request**. Roles and permissions are reloaded from the database, so changes apply immediately.
- **Anti-escalation**:
  - A user can only grant permissions they hold.
  - Only a Super Administrator can assign the Super Administrator role.
  - The last active Super Administrator cannot be removed or deactivated.
  - Users cannot change their own roles or deactivate themselves.
  - The Super Administrator role cannot be edited.
- **Branch scoping**: users limited to some branches only see data for those branches.
- The front-end hides unavailable actions, but this is only for usability. The API enforces every rule.

## Audit trail

Logins (successful and failed, with reason), logouts, password changes and resets, session revocations, setup, and
every create/update/deactivate of users, roles, branches and settings are recorded with actor, IP, user agent and
time. Audit entries are written in the same transaction as the change. Passwords and tokens are never logged.

Phase 2 adds patient, practitioner, room, appointment type and appointment events. **Opening a patient record
is itself logged** (`patients.viewed`), so the clinic can answer "who consulted this file?". For updates only the
names of the changed fields are recorded, never their values, so the audit log does not become a second copy of
patient data.

## Patient data (Phase 2)

- Patient records, appointments and their notes are stored only in the clinic's own database. Nothing is sent to any
  external service: no AI provider, no central server. From Phase 3, WhatsApp (when the clinic enables it) receives
  only what is described in the WhatsApp section below.
- The patient record is administrative. The notes fields warn staff not to type medical information there; clinical
  data will get its own access-controlled module.
- Consents (privacy notice under Law 18-07, SMS reminders, WhatsApp) are stored with the date they were given. Future
  reminder modules must check them before sending anything.
- Access is controlled by `patients.*` and `appointments.*` permissions. Appointments are scoped to the user's
  branches; patients are clinic-wide, because a patient may visit several sites.
- Patients are archived, never deleted. Archiving cancels their future appointments.

## WhatsApp and communications (Phase 3)

- **Off by default.** Nothing is sent until an administrator enters Meta credentials and enables WhatsApp.
- **Meta acts as a data processor.** Using the WhatsApp Business Platform transmits the patient's phone number and the
  message text to Meta. The clinic should mention it in its privacy notice and ANPDP declaration.
- **Consent.** Messages are only sent to patients whose WhatsApp consent is recorded; withdrawing consent cancels
  queued messages. Archived patients receive nothing.
- **Minimal content.** Template variables are limited to administrative data: first and last name, clinic name and
  phone, branch, date, time and practitioner. The appointment reason, type and notes cannot be used. Logged contacts
  warn staff not to record medical information.
- **Secrets.** The access token, app secret and webhook verify token are encrypted with AES-256-GCM
  (`APP_ENCRYPTION_KEY`, with a distinct associated-data label per field), never returned to the browser, never
  logged. The audit log records only *which* secret changed.
- **Webhook.** Incoming events are accepted only with a valid HMAC-SHA256 signature (`X-Hub-Signature-256`) computed
  with the app secret over the raw body, compared in constant time. The subscription handshake requires the verify
  token. Media files are only downloaded for voice-note transcription when the AI receptionist enables it (Phase 4);
  they are never stored.
- **No invented results.** Message statuses come from Meta's API responses and webhook events only. Failures are
  stored with Meta's error message and shown to staff.
- **Permissions.** `communications.view` (history), `communications.send` (sending, contact log) and
  `communications.configure` (WhatsApp settings, templates). Audit actions: `messaging.settings_updated`,
  `messaging.tested`, `message_templates.*`, `communications.message_sent`, `communications.contact_logged`
  (message text is not copied into the audit log).

## AI receptionist (Phase 4)

- **Off by default.** Nothing is sent to an AI provider until an administrator enters an API key and a model,
  acknowledges the data-processing notice (date and user recorded) and enables the receptionist. WhatsApp
  auto-reply and voice-note transcription are separate switches, also off by default.
- **The provider acts as a data processor.** Conversation text (and voice notes, if transcription is on) is sent to
  the AI provider chosen in Settings › AI receptionist (OpenAI, Groq, Google Gemini, OpenRouter or a custom OpenAI-compatible address). Free tiers may use data to improve their models: the clinic must check the provider's terms. Requests to OpenAI set `store: false`; the clinic should still check its account's
  retention settings, mention the processor in its privacy notice and ANPDP declaration, and use a project key with a
  spending limit. No central DentClinic server is involved.
- **Pseudonymisation before every call.** `pseudonymize()` (shared package, unit-tested) replaces e-mail addresses,
  phone numbers and long digit sequences (insurance or ID numbers) with `[EMAIL]` / `[NUMERO]`, and the patient's
  known names (Latin and Arabic first and last names, guardian) with `[NOM]`, as whole words in any case. The system
  prompt tells the model the caller is identified by phone and must not be asked for their name. The full text is kept
  only in the local `ai_messages` table.
- **No medical record leaves the server.** Tools return only clinic data (branches, practitioners, services, free
  slots) and the patient's upcoming appointments (date, time, practitioner, service). Notes, history, documents and
  patient identifiers are never sent. The system prompt forbids diagnoses and treatment advice and directs
  emergencies to the clinic or emergency services.
- **New callers cannot be booked directly.** Booking a new patient would require sending their name; instead, the
  assistant finds slots and hands the request to staff. Only patients matched by phone number (unambiguous match,
  not archived) can book or cancel, and only their own appointments.
- **The model never acts directly.** It can only request the tools listed in API_DOCUMENTATION.md; the API validates
  every argument, re-checks availability, and books through the same transactional service as staff. A booking
  outside opening hours, the 14-day window or a free slot is refused.
- **Limits.** Replies per conversation (beyond: hand-off) and per day (beyond: no reply); console endpoints are rate
  limited; uploads are limited by type and size and never stored.
- **Staff stay in control.** The assistant is silent for 12 h after a staff member writes to a number; staff can hand a
  conversation back or close it. Every reply is marked `ai_generated` in the inbox. Errors hand off to staff with
  the provider's message — no reply is ever invented.
- **Secrets.** The API key is encrypted with AES-256-GCM (associated data `ai.api_key`), never returned or logged.
- **Permissions.** `ai.view` (conversations), `ai.console` (tests, resume, close), `ai.configure` (settings). Audit
  actions: `ai.settings_updated`, `ai.tested`, `ai.conversation_started`, `ai.appointment_booked`,
  `ai.appointment_cancelled`, `ai.handed_off`, `ai.resumed`, `ai.transcribed` (no message content in the audit log).

## Licensing, updates and backups (Phase 7)

- **Central server boundary.** An installation sends the licence server only its licence key, installation ID,
  version, domain name and technical status (mode, Node.js version, platform, uptime) — the request schema
  admits nothing else, and the e2e suite asserts the exact fields. See [LICENSE_SERVER.md](LICENSE_SERVER.md).
- **Keys and tokens.** The licence key is stored encrypted (AES-256-GCM, associated data `license.key`) and only
  its last four characters are displayed; the server keeps only its SHA-256 hash. Licence tokens and update
  manifests are Ed25519-signed by the provider and verified offline with the public key of `license.json`; a
  forged token is ignored (tested).
- **Availability.** A network failure never blocks access to records: offline grace period, then read-only mode
  (reading, printing, CSV export, sign-in, backups stay available). Enforcement runs in a global guard after
  authentication and permissions; only unsafe methods are affected.
- **Updates.** Only packages offered by the licence server with a valid signature are installed; size and
  SHA-256 are checked, extraction is confined to the package folder, migrations are checked against the
  database, a backup precedes the switch, and a failed start rolls back the code and the database. Requires
  `system.update` (no role by default) and the user's password; audited (`updates.*`).
- **Backups.** Written to `storage/backups` with mode 600, never under a public path; file names are validated
  against a strict pattern (no path traversal). Download requires `system.backup` and the password (rate
  limited, audited); restore requires `system.restore` (no role by default), the password and an explicit
  confirmation, runs in maintenance mode after an automatic safety backup, and is audited. Backups contain
  health data: keep downloaded copies encrypted and off-site.
- **Dependencies.** `pnpm audit` reports no known vulnerability (overrides pin fixed versions of transitive
  development dependencies). The licence server package excludes the Prisma CLI.

### Security testing performed for 1.0.0

- Automated: 141 API e2e tests (RBAC, CSRF and origin checks, session revocation, lockout, branch scoping,
  licence enforcement, backups, injection attempts, headers and cookies, Argon2id storage, append-only audit),
  11 licence-server e2e tests (admin sessions, CSRF header, setup code, key hashing, installation limits,
  package access), unit tests of token signing and licence evaluation.
- End-to-end on packaged installations: activation, revocation → read-only, update 1.0.0 → 1.0.1, broken
  update → automatic rollback with database restore.
- Not performed: an external penetration test; recommended before a large-scale rollout.

## Transport and headers

- HTTPS is mandatory in production: the API refuses to start with `NODE_ENV=production` unless `COOKIE_SECURE=true`. On a VPS, Nginx adds HSTS.
- `helmet` on the API. On the web: a strict CSP, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, and a `Permissions-Policy` that disables camera, microphone, geolocation and payment.
- Swagger is disabled unless `SWAGGER_ENABLED=true`, and blocked by the provided Nginx configuration.

## Input handling

- Every body, query and parameter is validated with Zod schemas shared between the front-end and the API. Unknown fields are stripped.
- Prisma uses parameterised queries. No raw SQL is built from user input.
- React escapes output, and no HTML from users is rendered.
- Redirects after login only accept relative internal paths (no open redirect).

## Secrets

- `.env` (mode 600) is git-ignored and holds `DATABASE_URL` and `APP_ENCRYPTION_KEY`. No secret is exposed to the browser bundle; the web only knows `API_INTERNAL_URL`.
- `APP_ENCRYPTION_KEY` encrypts stored third-party credentials with AES-256-GCM (WhatsApp since Phase 3; telephony and AI providers later). Back it up separately from database backups: without it, the WhatsApp credentials must be entered again.
- Backups contain health data: encrypt them (`BACKUP_GPG_RECIPIENT`) and keep them off public paths. In-app backups are not encrypted on the server (same trust boundary as the database); encrypt downloaded copies.

## Operator checklist

- [ ] HTTPS certificate valid; `COOKIE_SECURE=true`; `NODE_ENV=production`
- [ ] Strong unique database password; MySQL not exposed to the internet
- [ ] `setup-token.txt` deleted and `SETUP_TOKEN` removed after setup
- [ ] `SWAGGER_ENABLED=false`
- [ ] Daily encrypted backups copied off-site; a restore test performed
- [ ] Staff accounts personal (no shared logins); least-privilege roles; leavers deactivated promptly
- [ ] OS and Node.js security updates applied
- [ ] ANPDP formalities completed by the clinic (including WhatsApp and AI processors if enabled)
- [ ] AI receptionist: project API key with a spending limit; provider data retention reviewed
- [ ] Licence server: HTTPS, strong admin password, `storage/signing-key.pem` and its database backed up
- [ ] `system.restore` and `system.update` granted only to people who need them

## Known limitations (Phase 1)

- A locked account returns a distinct `errors.accountLocked` message, which reveals that the e-mail exists while the lock lasts (15 minutes). This trade-off favours clarity for staff.
- There is no two-factor authentication yet (planned).
- There is no self-service password reset by e-mail: administrators reset passwords and the user changes it at the next login.
- The audit log is append-only by application design but not cryptographically chained.

## Reporting a vulnerability

Report security issues privately to the maintainer of your installation or the software provider. Do not open public issues.
