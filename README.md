# DentClinic AI DZ

Dental clinic management and AI automation platform for Algerian clinics. **Original design, code and branding.**

Each clinic runs **its own installation** (web front-end + API + MySQL database) on shared cPanel
hosting or a VPS. Patient data stays in the clinic's database. The provider's central licence server
(`apps/license-server`) manages licences and updates and never receives patient data.

> **Status: version 1.0.0 — Phase 7 (licensing, updates, production) complete.** Phase 1 delivered authentication, users, roles
> and permissions, clinic settings, branches, audit log, first-run setup and dashboard. Phase 2 added the
> patient CRM, practitioners, rooms, appointment types and the appointment calendar. Phase 3 added WhatsApp
> messaging, automatic appointment messages, the communication history and notifications. Phase 4 adds the AI
> receptionist (OpenAI) on WhatsApp, with voice-note transcription, scheduling tools and a test console. Phase 5
> adds team tasks, automatic follow-ups, consent-based WhatsApp campaigns and the call log with IP PBX integration.
> Phase 6 adds invoicing, payments, expenses, the daily cash register, analytics and CSV/PDF reports. Phase 7
> (version 1.0.0) adds licensing with an offline grace period, the licence server, in-app updates with automatic
> rollback, backups from the application, security testing and production packages (see `CHANGELOG.md`).

## Features (Phase 1)

- Secure first-run setup (one-time token, or the `pnpm setup:admin` CLI) that creates the clinic and the first Super Administrator
- Login and logout with server-side sessions in HttpOnly cookies, CSRF protection, account lockout, idle and absolute timeouts
- Forced password change, user profile, and an active sessions list with revocation
- Users: create, edit, deactivate/reactivate, reset password, branch scoping
- Seven system roles plus custom roles, a configurable permission matrix and anti-escalation rules
- Clinic settings: identity, NIF/NIS/RC/AI, wilaya, working hours, default language, session timeout
- Branches (sites) with soft delete
- Audit log of security and administrative actions
- Dashboard built only from real data: users, branches, active sessions and login activity over a selectable period
- French (default), Arabic (full RTL) and English; light and dark themes; responsive layout

## Features (Phase 2)

- Patient CRM: sequential file numbers (`P-000001`), Latin and Arabic names, guardian for minors, CNAS/CASNOS coverage, CRM source, dated consents (privacy notice, SMS, WhatsApp), duplicate detection before creation, archive/restore, appointment history and statistics
- Practitioners with specialty, calendar colour, branches and an optional link to a user account
- Treatment rooms / chairs per branch; appointment types with default duration and colour
- Appointment calendar: day view (one column per practitioner), week view (one practitioner), list view (default on phones); click a free slot to book; opening hours shaded; current-time line; RTL-aware
- Booking with server-side conflict detection on practitioner, room and patient, safe under concurrent requests
- Status workflow: scheduled → confirmed → arrived → in progress → completed, plus cancellation (with reason) and no-show (only once the start time has passed)
- Dashboard: active and new patients, today's appointments, appointments per day, today's agenda

## Features (Phase 3)

- WhatsApp Business Platform (Meta Cloud API), disabled by default: credentials stored encrypted, connection test against the real API, webhook with signature verification
- Automatic appointment confirmation, reminder (configurable delay) and cancellation notice, only for patients who gave WhatsApp consent, using templates approved by Meta in the patient's language; obsolete messages (rescheduled or cancelled appointment, consent withdrawn) are cancelled instead of sent
- Communications inbox: conversations per patient and for unknown numbers, unread replies, free-text replies within WhatsApp's 24-hour window, approved templates otherwise, delivery and read receipts, provider errors shown as received
- Contact log for phone calls and visits at the desk; communication history on the patient record; send a template from an appointment
- In-app notifications for new messages and failed sends; WhatsApp figures on the dashboard
- Message content limited to administrative data (no visit reason or notes); `pnpm messaging:run` for cron on hosts that suspend idle processes

## Features (Phase 4)

- AI receptionist (OpenAI, key entered by the clinic and stored encrypted), disabled by default and enabled only after the administrator acknowledges the data-processing notice
- Automatic WhatsApp replies in French, Arabic, Algerian Darija or English: opening hours, practical information, free slots, booking and (optionally) cancellation for patients recognised by their number; new callers' requests handed to staff
- Scheduling tools executed by the API: opening hours, practitioner and patient conflicts, 1-hour lead time, 14-day window, same transactional booking as staff
- Pseudonymisation before every call (names, phone numbers, e-mails, ID numbers); no medical record sent; `store: false`
- Voice notes transcribed (WhatsApp and the console microphone); audio never stored
- Hand-off to staff on request, limits, provider errors or unsent replies, with notifications; staff can hand a conversation back or close it; the assistant stays silent for 12 h after a staff reply
- Console (`/ai-receptionist`): conversation list and transcripts with tool steps, test as an unknown caller or as a patient, microphone dictation; dashboard figures

## Features (Phase 5)

- Team tasks (`/follow-ups`): call-backs, follow-ups, recalls, missed appointments; assignment with notification, due dates, overdue view, closing with an outcome
- Automatic follow-ups: after a completed appointment (optionally per type), after a no-show, or a recall after N days without a visit. Action: approved WhatsApp template, a task, or WhatsApp with a task as fallback; each appointment handled once per rule
- WhatsApp campaigns (`/campaigns`): separate marketing consent, non-medical segments (inactivity, last visit, age, sex, wilaya, branch, language), live recipient count, draft → launch → stop, delivery statistics, automatic `STOP` opt-out
- Call log (`/calls`): manual entries, daily figures, call-back tasks for missed calls; IP PBX events (Asterisk, FreePBX, 3CX…) signed with an encrypted secret, idempotent, no audio received ([TELEPHONY.md](documentation/TELEPHONY.md))
- Dashboard figures for tasks, calls and campaigns

## Features (Phase 6)

- Price list (`/settings/treatments`) and invoices (`/invoices`): drafts, issue with gap-free numbers `F2027-00001`, line and overall discounts, exact decimal amounts in DZD, cancellation with a reason, printable A4 invoice with the clinic's NIF/NIS/RC/AI (browser PDF)
- Payments: full or partial, cash, CIB, Edahabia, CCP, bank transfer, cheque; receipts `R2027-00001`; over-payment and double payment refused; voiding with a reason. No online payment processing
- Expenses (`/expenses`) by category, and the daily cash register (`/cash`): totals by method, expected vs counted cash, closing that locks the day, reopening by a manager
- Reports (`/reports`): appointments and no-show rate, new and returning patients, practitioner performance, revenue, expenses, outstanding with aging, campaigns, calls and AI receptionist; day or month grouping, branch filter, CSV export (Excel-ready in FR/AR/EN) and print/PDF
- Dashboard: collected today and this month, outstanding, top practitioners; patient file billing card; “Invoice” button on completed appointments
- Finance permissions per role: receptionists invoice and take payments but do not see reports or expenses; every financial change is audited

## Features (Phase 7 — 1.0.0)

- Licensing (*Licence et mises à jour*): 30-day trial, key activation, lifetime licence with optional maintenance or subscription, paid options (WhatsApp, AI, telephony, marketing) and user/branch limits; Ed25519-signed tokens checked offline; 30-day offline grace period; read-only mode (never a lock-out) when the licence is no longer valid
- Licence server for the provider (`apps/license-server`): clinics, keys, installations, versions; no patient data — see [documentation/LICENSE_SERVER.md](documentation/LICENSE_SERVER.md)
- In-app updates: signed and checksummed packages, migration check, pre-update backup, automatic rollback — see [documentation/UPDATES.md](documentation/UPDATES.md)
- Backups (*Sauvegardes*): SQL backups from the application, nightly automatic backup, password-protected download, restore with safety backup
- Release packages for cPanel without terminal and for VPS (`infrastructure/vps/dentclinic.service`)

## Stack

| Layer | Technology |
|---|---|
| Web | Next.js 16 (App Router, standalone output), React 19, TypeScript, Tailwind CSS 4, shadcn-style UI (Radix), Lucide, React Hook Form, Zod, TanStack Query, Recharts |
| API | NestJS 12 (REST, ESM), Swagger/OpenAPI, Zod validation shared with the web |
| Data | MySQL 8 (utf8mb4), Prisma 7 with the MariaDB driver adapter (no native engine binary) |
| Monorepo | pnpm workspaces |

## Quick start (development)

```bash
pnpm install
cp .env.example .env          # set DATABASE_URL and APP_ENCRYPTION_KEY
pnpm db:migrate               # apply migrations
pnpm build:packages
pnpm dev                      # API on :4000, web on :3000
```

Open http://localhost:3000/setup and enter the setup token, which is printed in the API log and stored in `storage/setup-token.txt`.

## Repository layout

```
apps/api              NestJS API (modules: auth, setup, users, roles, settings, branches, audit, dashboard, reference, health,
                      patients, practitioners, resources (rooms, appointment types), appointments, communications, ai,
                      followups, campaigns, calls, finance, reports, license, backups, updates)
apps/web              Next.js front-end
apps/license-server   Provider's licence and update server (Express, own Prisma schema and database)
packages/database     Prisma schema, migrations, client, reference-data sync
packages/shared       Zod schemas, permissions, constants, Algerian phone and wilaya helpers (shared by API and web)
packages/translations FR / AR / EN messages (type-checked for parity)
packages/ui           UI components
infrastructure        Nginx, systemd, cPanel startup files, backup/restore and build scripts
documentation         Architecture, installation, deployment, security and operations guides
```

## Commands

| Command | Purpose |
|---|---|
| `pnpm dev` | Run the API and web in watch mode |
| `pnpm build` | Build every package |
| `pnpm typecheck` / `pnpm lint` | TypeScript and ESLint |
| `pnpm test` | Unit tests (shared, translations, API, web) |
| `pnpm test:e2e` | API end-to-end tests against a real MySQL `*_test` database |
| `pnpm db:migrate` / `pnpm db:status` | Apply migrations / show migration status |
| `pnpm setup:admin` | Create the clinic and first administrator from the shell |
| `pnpm messaging:run` | Run one WhatsApp sending pass (for cron on shared hosting) |

## Documentation

- [Architecture](documentation/ARCHITECTURE.md)
- [Database](documentation/DATABASE.md)
- [Installation](documentation/INSTALLATION.md)
- [cPanel deployment](documentation/CPANEL_DEPLOYMENT.md)
- [VPS deployment](documentation/VPS_DEPLOYMENT.md)
- [API](documentation/API_DOCUMENTATION.md)
- [Security](documentation/SECURITY.md)
- [Backup and restore](documentation/BACKUP_RESTORE.md)
- [Environment variables](documentation/ENVIRONMENT_VARIABLES.md)
- [Telephony (IP PBX)](documentation/TELEPHONY.md)
- [Changelog](CHANGELOG.md)
