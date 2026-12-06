# Changelog

All notable changes to this project are documented here. Versions follow [Semantic Versioning](https://semver.org/).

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
