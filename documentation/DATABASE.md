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
| `system_state` | Key/value installation state (setup token hash; licence cache later). |
| `wilayas` | 58 wilayas (code, FR and AR names), synchronised at start-up. |
| `communes` | Communes per wilaya. The table exists but is **not populated yet** (see below). |
| `branches` | Clinic sites: name, code, phone, address, wilaya, main flag, active flag, soft delete. |
| `users` | Staff accounts: email (unique), names, phone, Argon2id hash, locale, active flag, `all_branches`, forced password change, failed-login counter, lock time, last login. |
| `roles` | System roles (`SUPER_ADMIN`, `CLINIC_ADMIN`, `DENTIST`, `ASSISTANT`, `RECEPTIONIST`, `ACCOUNTANT`, `MANAGER`) and custom roles. |
| `permissions` | Permission catalogue (`users.create`, …), synchronised from `packages/shared`. |
| `role_permissions` | Role ↔ permission. |
| `user_roles` | User ↔ role. |
| `user_branches` | User ↔ branch (used when `all_branches = 0`). |
| `sessions` | Server-side sessions: SHA-256 of the session token and of the CSRF token, IP, user agent, last activity, expiry, revocation. |
| `audit_logs` | Who did what, when, from where: action, entity, entity ID, metadata JSON, IP, user agent. |

## Migrations

| Migration | Content |
|---|---|
| `20261205145433_init_phase1_foundation` | All Phase 1 tables, indexes and foreign keys |
| `20261205150000_clinic_settings_singleton` | `CHECK (id = 1)` on `clinic_settings` |

Commands:

```bash
pnpm db:migrate        # apply pending migrations (production-safe: prisma migrate deploy)
pnpm db:status         # list applied / pending migrations
pnpm db:migrate:dev    # development only: create a new migration from schema changes (needs SHADOW_DATABASE_URL)
pnpm db:generate       # regenerate the Prisma client
```

Rules:

- Never edit an applied migration; add a new one.
- Never run `prisma migrate reset` or `db push` against a clinic database.
- Back up before upgrading (see `BACKUP_RESTORE.md`).

## Reference data

At every API start-up, `syncReferenceData()` idempotently upserts the wilayas, the permission catalogue
and the seven system roles. Default role permissions are only granted when a permission or role is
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
