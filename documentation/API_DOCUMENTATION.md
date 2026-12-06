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
| 409 | `errors.conflict`, `errors.emailTaken`, `errors.roleInUse`, `errors.appointmentConflict`, `errors.invalidStatusTransition`, `errors.appointmentLocked`, … | Duplicate, constraint violation or business rule |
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
| `GET /dashboard/summary?from&to&branchId` | `dashboard.view` | Counts and login activity per day (range ≤ 366 days). From Phase 2 also `patients` and `appointments` sections, each `null` without the matching view permission |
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

## Endpoints (Phase 2)

| Method & path | Permission | Description |
|---|---|---|
| `GET /patients` | `patients.view` | Paginated list. `search` matches names (Latin and Arabic), file number and phones; `status` = active / archived / all; `branchId` (primary branch). Includes the next appointment |
| `GET /patients/duplicates?phone&firstName&lastName&dateOfBirth&excludeId` | `patients.view` | Possible duplicates (same phone or guardian phone, or same name and date of birth) |
| `GET /patients/:id` | `patients.view` | Detail with statistics. Writes a `patients.viewed` audit entry |
| `POST /patients` | `patients.create` | Create. A phone or a guardian phone is required. The file number is assigned by the server |
| `PUT /patients/:id` | `patients.update` | Update (an archived patient must be restored first) |
| `POST /patients/:id/archive` | `patients.archive` | Archive and cancel future scheduled/confirmed appointments |
| `POST /patients/:id/restore` | `patients.archive` | Restore |
| `GET /practitioners?branchId&includeInactive` | `practitioners.view` | Practitioners in the user's branches |
| `POST /practitioners` | `practitioners.manage` | Create (`branchIds` required; `userId` optional and unique) |
| `PUT /practitioners/:id` | `practitioners.manage` | Update |
| `DELETE /practitioners/:id` | `practitioners.manage` | Soft delete; refused with `errors.practitionerHasAppointments` while upcoming appointments exist |
| `GET /rooms?branchId&includeInactive` | `branches.view` | Rooms in the user's branches |
| `POST /rooms`, `PUT /rooms/:id`, `DELETE /rooms/:id` | `branches.manage` | Manage rooms (names unique per branch) |
| `GET /appointment-types?includeInactive` | `appointments.view` | Appointment types |
| `POST /appointment-types`, `PUT /appointment-types/:id`, `DELETE /appointment-types/:id` | `settings.update` | Manage types (duration 5–480 min, multiple of 5) |
| `GET /settings/schedule` | `appointments.view` | Working hours, default appointment length and timezone, for the calendar |
| `GET /appointments?from&to&branchId&practitionerId&patientId&includeCancelled` | `appointments.view` | Either `patientId` (full history, newest first) or `from` + `to` (≤ 62 days, chronological). Scoped to the user's branches |
| `GET /appointments/:id` | `appointments.view` | Detail |
| `POST /appointments` | `appointments.create` | `{ branchId, patientId, practitionerId, roomId?, typeId?, date, startTime, durationMinutes, reason?, notes?, source }`. Local date and time in Africa/Algiers |
| `PUT /appointments/:id` | `appointments.update` | Update. Date, time, duration, practitioner, room, branch and patient can only change while the status is SCHEDULED or CONFIRMED (`errors.appointmentLocked`) |
| `POST /appointments/:id/status` | `appointments.update` | `{ status }`: CONFIRMED, SCHEDULED, ARRIVED, IN_PROGRESS or COMPLETED, following the allowed transitions |
| `POST /appointments/:id/cancel` | `appointments.cancel` | `{ status: "CANCELLED", cancelReason? }` or `{ status: "NO_SHOW" }` (only after the start time) |

### Booking conflicts

When the slot overlaps another appointment that is not cancelled or a no-show, the API answers `409` with
`code: "errors.appointmentConflict"`, and `issues` says what clashes:

```json
{ "statusCode": 409, "code": "errors.appointmentConflict",
  "issues": [{ "path": "practitionerId", "message": "errors.appointmentConflictPractitioner" },
             { "path": "roomId", "message": "errors.appointmentConflictRoom" }] }
```

Possible paths: `practitionerId`, `roomId`, `patientId`. The check runs inside a transaction that locks the
practitioner, room and patient rows, so simultaneous bookings cannot both succeed.

## Example (curl)

```bash
B=https://clinic.example.dz/api/v1
curl -c jar -b jar -H 'Content-Type: application/json' -H 'Origin: https://clinic.example.dz' \
     -d '{"email":"admin@clinic.dz","password":"…"}' $B/auth/login
CSRF=$(awk '/dc_csrf/ {print $7}' jar)
curl -b jar "$B/users?page=1&pageSize=20"
curl -b jar -c jar -X POST -H "X-CSRF-Token: $CSRF" -H 'Origin: https://clinic.example.dz' $B/auth/logout
```
