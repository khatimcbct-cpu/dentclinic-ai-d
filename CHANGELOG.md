# Changelog

All notable changes to this project are documented here. Versions follow [Semantic Versioning](https://semver.org/).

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
- Phase 2: patients (CRM), doctors, rooms, appointment calendar.
- Phase 3: dental chart, treatment plans, clinical records and documents.
- Phase 4: billing, payments (cash, CIB, EDAHABIA, CCP, transfer), quotes, expenses.
- Phase 5: SMS/WhatsApp reminders and notifications.
- Phase 6: AI assistant and AI voice receptionist (FR / AR / Darija), with privacy safeguards.
- Phase 7: central licence server, signed updates.
