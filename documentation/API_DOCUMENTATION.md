# API documentation

Base URL: `/api/v1`. Interactive OpenAPI documentation (Swagger UI) is available at `/api/docs` when
`SWAGGER_ENABLED=true` (development). Request schemas there are generated from the same Zod schemas the API
validates with.

## Conventions

- JSON in and out. Dates are ISO 8601 (UTC). Calendar dates such as `from`/`to` use `YYYY-MM-DD` in Africa/Algiers.
- **Authentication**: the `dc_session` cookie (HttpOnly) is set by `POST /auth/login`. There are no bearer tokens.
- **CSRF**: every `POST`/`PUT`/`PATCH`/`DELETE` must send the `X-CSRF-Token` header with the value of the `dc_csrf` cookie, plus an `Origin` (or `Referer`) matching `APP_URL`. Public routes such as login and setup are exempt from the CSRF token but still check the origin.
- **Pagination**: `?page=1&pageSize=20` returns `{ items, total, page, pageSize }`.
- **Errors**: `{ "statusCode": 403, "code": "errors.forbidden", "message": "…", "issues": [{ "path": "email", "message": "…" }] }`. `code` is a stable, translatable key. The complete list is in `packages/shared/src/errors.ts`.

| Status | Code | Meaning |
|---|---|---|
| 400 | `errors.validation` | Invalid input (`issues` lists the fields) |
| 401 | `errors.unauthenticated`, `errors.invalidCredentials`, `errors.accountLocked` | No valid session / wrong credentials / locked for 15 min after 5 failures |
| 403 | `errors.forbidden`, `errors.csrf`, `errors.passwordChangeRequired`, `errors.accountInactive` | Missing permission / CSRF or origin failure / must change password first / account deactivated |
| 404 | `errors.notFound` | Unknown resource |
| 409 | `errors.conflict`, `errors.emailTaken`, `errors.roleInUse`, … | Duplicate or constraint violation |
| 429 | `errors.rateLimited` | Rate limit exceeded |

## Endpoints (Phase 1)

| Method & path | Permission | Description |
|---|---|---|
| `GET /health` | public | `{ status, database, version }` |
| `GET /setup/status` | public | `{ setupRequired }` |
| `POST /setup` | public + setup token | Creates the clinic, main branch and Super Administrator (one time) |
| `GET /settings/public` | public | Clinic name and default locale (for the login page) |
| `GET /reference/wilayas` | public | The 58 wilayas (FR/AR) |
| `POST /auth/login` | public | `{ email, password }` → session cookies and current user |
| `POST /auth/logout` | authenticated | Revokes the current session |
| `GET /auth/me` | authenticated | Current user, roles, permissions, branches |
| `POST /auth/change-password` | authenticated | `{ currentPassword, newPassword }`. Revokes the user's other sessions |
| `PATCH /auth/profile` | authenticated | Names, phone, locale |
| `GET /auth/sessions` | authenticated | The user's active sessions |
| `DELETE /auth/sessions/:id` | authenticated | Revoke one of the user's sessions |
| `GET /dashboard/summary?from&to` | `dashboard.view` | Counts and login activity per day (range ≤ 366 days) |
| `GET /users` | `users.view` | List (`search`, `roleId`, `status` = active / inactive / all) |
| `GET /users/:id` | `users.view` | Detail |
| `POST /users` | `users.create` | Create (temporary password, forced change at first login) |
| `PUT /users/:id` | `users.update` | Update profile, roles, branches |
| `POST /users/:id/deactivate` | `users.deactivate` | Deactivate and revoke sessions |
| `POST /users/:id/activate` | `users.deactivate` | Reactivate |
| `POST /users/:id/reset-password` | `users.reset_password` | Set a temporary password and revoke sessions |
| `GET /permissions` | `roles.view` | Permission catalogue |
| `GET /roles` | `roles.view` | Roles with permissions and user counts |
| `POST /roles` | `roles.manage` | Create a custom role |
| `PUT /roles/:id` | `roles.manage` | Update name and permissions (Super Admin role is read-only) |
| `DELETE /roles/:id` | `roles.manage` | Delete an unused custom role |
| `GET /settings` | `settings.view` | Clinic settings |
| `PUT /settings` | `settings.update` | Update clinic settings |
| `GET /branches` | `branches.view` | Branches (scoped to the user's branches) |
| `POST /branches` | `branches.manage` | Create |
| `PUT /branches/:id` | `branches.manage` | Update |
| `DELETE /branches/:id` | `branches.manage` | Soft delete (not the main branch) |
| `GET /audit-logs` | `audit.view` | Filter by action, user, entity and date range |

## Example (curl)

```bash
B=https://clinic.example.dz/api/v1
curl -c jar -b jar -H 'Content-Type: application/json' -H 'Origin: https://clinic.example.dz' \
     -d '{"email":"admin@clinic.dz","password":"…"}' $B/auth/login
CSRF=$(awk '/dc_csrf/ {print $7}' jar)
curl -b jar "$B/users?page=1&pageSize=20"
curl -b jar -c jar -X POST -H "X-CSRF-Token: $CSRF" -H 'Origin: https://clinic.example.dz' $B/auth/logout
```
