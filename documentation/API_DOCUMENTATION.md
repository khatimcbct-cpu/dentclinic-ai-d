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
| `GET /dashboard/summary?from&to&branchId` | `dashboard.view` | Counts and login activity per day (range ≤ 366 days). From Phase 2 also `patients` and `appointments` sections, and from Phase 3 `messaging` (WhatsApp counts), each `null` without the matching view permission |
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

## Endpoints (Phase 3)

| Method & path | Permission | Description |
|---|---|---|
| `GET /communications/status` | `communications.view` | `{ whatsappEnabled }` |
| `GET /communications/conversations?search&page&pageSize` | `communications.view` | One row per patient (or per unknown number): last message, `awaitingReply` (patient messages since the last message sent by staff). `search` matches names, file number and phone (local `0770…` or `+213…` form) |
| `GET /communications/messages?patientId \| phone&limit` | `communications.view` | Thread in chronological order, with `windowOpen` / `windowClosesAt` (24 h WhatsApp customer-service window) and `whatsappConsent` |
| `GET /communications/templates` | `communications.send` | Active templates that can be sent |
| `POST /communications/messages/template` | `communications.send` | `{ patientId, templateId, appointmentId? }`. Sends an approved template now. Values come from the patient, the clinic and the appointment; templates that need date/time/practitioner/branch require `appointmentId`. Returns the stored message, including `status: "FAILED"` and the provider's error message if WhatsApp refused it |
| `POST /communications/messages/text` | `communications.send` | `{ patientId \| phone, body }`. Free text, only while the 24 h window is open (`409 errors.whatsappWindowClosed`) |
| `POST /communications/logs` | `communications.send` | `{ patientId, channel: PHONE \| IN_PERSON \| OTHER, direction, body, appointmentId? }`. Records a contact in the history (nothing is sent) |
| `GET /messaging/settings` | `communications.configure` | WhatsApp configuration. Secrets are never returned (`hasAccessToken`, `hasAppSecret` only); includes the webhook URL and verify token |
| `PUT /messaging/settings` | `communications.configure` | Update. Empty `accessToken` / `appSecret` keep the stored values. Enabling requires the phone number ID, token, app secret and `APP_ENCRYPTION_KEY` (`400 errors.whatsappNotConfigured`, with the missing fields in `issues`) |
| `POST /messaging/settings/verify-token` | `communications.configure` | Generates a new webhook verify token |
| `POST /messaging/test` | `communications.configure` | Reads the phone number from the Graph API with the stored credentials (no message is sent). Returns `{ ok, displayPhone, verifiedName, message }`, `message` being Meta's error text |
| `GET/POST /messaging/templates`, `PUT/DELETE /messaging/templates/:id` | `communications.configure` | Templates: `{ purpose, locale, providerName, languageCode, body, variables[], isActive }`. One per purpose and patient language. `variables` maps each `{{n}}` placeholder to `patientFirstName`, `patientLastName`, `clinicName`, `clinicPhone`, `branchName`, `date`, `time` or `practitionerName` |
| `GET /notifications?unreadOnly` | authenticated | The user's 30 latest notifications and the unread count |
| `POST /notifications/:id/read`, `POST /notifications/read-all` | authenticated | Mark as read |

## Endpoints (Phase 4)

| Method & path | Permission | Description |
|---|---|---|
| `GET /ai/status` | `ai.view` | `{ enabled, transcription }` |
| `GET /ai/settings` | `ai.configure` | Receptionist configuration. The key is never returned (`hasApiKey`); includes `repliesToday`, `whatsappEnabled`, `encryptionAvailable`, acknowledgement and last test |
| `PUT /ai/settings` | `ai.configure` | `{ enabled, apiKey?, model, transcriptionModel, assistantName, clinicInstructions, whatsappAutoReply, transcribeVoiceNotes, allowBooking, allowCancellation, maxRepliesPerConversation (5–100), dailyReplyLimit (10–5000), acknowledgeDataProcessing }`. Empty `apiKey` keeps the stored key. Enabling requires the key, the model, `APP_ENCRYPTION_KEY` (`400 errors.aiNotConfigured` with `issues`) and the acknowledgement (`400 errors.aiAcknowledgementRequired`). Voice-note transcription requires a transcription model |
| `POST /ai/settings/test` | `ai.configure` | Calls `GET /models/{model}` (and the transcription model) with the stored key; nothing is generated. Returns `{ ok, message, modelAvailable, transcriptionModelAvailable }`, `message` being the provider's error text |
| `GET /ai/conversations?channel&status&page&pageSize` | `ai.view` | Conversations, most recent activity first, with the last message |
| `GET /ai/conversations/:id` | `ai.view` | Conversation with its full transcript (user, assistant and tool steps) |
| `POST /ai/conversations/:id/resume` | `ai.console` | Hands a `HANDED_OFF` conversation back to the assistant (reply counter reset) |
| `POST /ai/conversations/:id/close` | `ai.console` | Closes a conversation: the assistant no longer answers in it |
| `POST /ai/console` | `ai.console` | `{ patientId? }`. Starts a test conversation, as an unknown caller or as a registered patient. **Actions are real** (bookings and cancellations go to the calendar); nothing is sent on WhatsApp |
| `POST /ai/console/:id/messages` | `ai.console` | `{ text }` (1–2000). Returns `{ conversation, reply }`. Errors: `409 errors.aiDisabled`, `409 errors.aiConversationClosed`, `429 errors.aiLimitReached`, `502 errors.aiProviderError` (provider message in `message`); the patient message is stored in every case |
| `POST /ai/console/transcribe` | `ai.console` | `multipart/form-data` with `audio` (webm, ogg, mp3, m4a, wav, aac, amr; ≤ `AI_MAX_AUDIO_MB`). Returns `{ text }`; the audio is not stored |

### Assistant tools

The model can only request these tools; the API validates and executes them:

| Tool | Available | Effect |
|---|---|---|
| `list_services` | always | Active branches, practitioners and appointment types |
| `find_available_slots` | always | Up to 8 free slots in the next 14 days: inside opening hours, ≥ 1 h ahead, no practitioner or patient conflict |
| `list_upcoming_appointments` | known patient | The patient's scheduled or confirmed future appointments |
| `book_appointment` | known patient + booking allowed | Re-checks the slot, then books through the same service as staff (row locks, conflict checks), source `AI_RECEPTIONIST` |
| `cancel_appointment` | known patient + cancellation allowed | Cancels one of the patient's own future appointments |
| `transfer_to_staff` | always | Status `HANDED_OFF`, `AI_HANDOFF` notification to users with `ai.view` |

### WhatsApp webhook

`/api/v1/webhooks/whatsapp` is called by Meta, not by the browser. It is public, excluded from Swagger and from
rate limiting.

- `GET ?hub.mode=subscribe&hub.verify_token=…&hub.challenge=…`: answers the challenge (text/plain) when the token
  matches the one shown in *Administration › WhatsApp*, otherwise `403`.
- `POST`: accepted only with a valid `X-Hub-Signature-256` header (HMAC-SHA256 of the raw body with the app secret),
  otherwise `401`. Processes `statuses` (sent → delivered → read, never backwards; `failed` with Meta's error) and
  incoming `messages` (text, button replies; other types are stored as `[image]`, `[audio]`… and media are not
  downloaded). Duplicate deliveries are ignored. Always answers `200 { received: true }` once the signature is valid.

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

## Endpoints (Phase 5)

### Follow-ups and tasks

| Method & path | Permission | Description |
|---|---|---|
| `GET /follow-ups/rules` | `followups.view` | Automatic follow-up rules, with the number of messages and tasks each created |
| `POST /follow-ups/rules`, `PUT/DELETE /follow-ups/rules/:id` | `followups.configure` | `{ name, trigger, delayDays, appointmentTypeId?, action, isActive }`. Triggers: `AFTER_COMPLETED` (1–365 days, optional appointment type), `NO_SHOW` (0–60), `RECALL` (30–1095 days since the last completed visit, skipped when the patient has a future appointment). Actions: `WHATSAPP`, `TASK`, `WHATSAPP_OR_TASK`. Deleting a rule cancels its queued messages; created tasks are kept |
| `GET /follow-ups/tasks?search&status&assignee=all\|me\|unassigned&due=all\|overdue\|today&type&patientId&page&pageSize` | `followups.view` | Tasks |
| `GET /follow-ups/tasks/summary` | `followups.view` | `{ open, overdue, dueToday, mine }` (overdue = due before today) |
| `GET /follow-ups/tasks/:id` | `followups.view` | One task |
| `GET /follow-ups/assignees` | `followups.manage` | Active users who can be assigned |
| `POST /follow-ups/tasks`, `PUT /follow-ups/tasks/:id` | `followups.manage` | `{ type, title, patientId?, phone?, dueAt, assignedToId? }`. A patient or a phone is required (`errors.taskSubjectRequired`). Assigning someone else notifies them (`TASK_ASSIGNED`) |
| `POST /follow-ups/tasks/:id/close` | `followups.manage` | `{ status: DONE\|CANCELLED, outcome? }`. `409 errors.taskClosed` if already closed |

Rules run in the background pass (in-process worker and `messaging-run` cron). Each appointment is handled at most
once per rule (`follow_up_tasks.dedupe_key` / `messages.dedupe_key`), and only appointments from at most 7 days
before the rule was created are considered, so a new rule never messages the whole history.

### Campaigns (WhatsApp marketing)

| Method & path | Permission | Description |
|---|---|---|
| `GET /campaigns?status&page&pageSize` | `marketing.view` | Campaigns with sending statistics (counts only) |
| `GET /campaigns/templates` | `marketing.view` | Active `MARKETING` templates |
| `POST /campaigns/preview` | `marketing.view` | `{ segment }` → `{ recipients, withoutConsent, tooLarge }` |
| `GET /campaigns/:id` | `marketing.view` | One campaign |
| `POST /campaigns`, `PUT/DELETE /campaigns/:id` | `marketing.manage` | Drafts only (`409 errors.campaignNotEditable`). `{ name, templateId, segment, scheduledAt? }`; segment: `inactiveMonthsMin`, `visitedWithinMonths`, `ageMin`, `ageMax`, `sex`, `wilayaCodes[]`, `branchId`, `locale`, `excludeWithUpcoming` |
| `POST /campaigns/:id/launch` | `marketing.manage` | Requires WhatsApp to be enabled. Freezes the recipient list (patients with WhatsApp **and** marketing consent, ≤ 5000) and queues one message each. Errors: `errors.campaignNoRecipients`, `errors.campaignTooLarge` |
| `POST /campaigns/:id/cancel` | `marketing.manage` | Stops a campaign; unsent messages are cancelled |

Campaign messages go out 20 per pass after the transactional messages, and consent is checked again before each
one. An inbound WhatsApp reply `STOP` (also `ARRET`, `ARRÊT`, `DESABONNER`, `UNSUBSCRIBE`, `توقف`, `إلغاء`; the whole reply must be the keyword) removes the patient's
marketing consent and cancels their pending campaign messages.

### Calls and telephony

| Method & path | Permission | Description |
|---|---|---|
| `GET /calls?search&direction&status&patientId&page&pageSize` | `calls.view` | Call log |
| `GET /calls/stats` | `calls.view` | Today's `{ inbound, outbound, missed, awaitingCallback }` |
| `GET /calls/:id` | `calls.view` | One call |
| `POST /calls` | `calls.log` | `{ patientId?, phone?, direction, status, startedAt, durationSec?, note?, createCallbackTask }` |
| `GET/PUT /telephony/settings` | `calls.configure` | `{ enabled, createMissedCallTasks }`; enabling requires a secret. The secret is never returned (`hasSecret`) |
| `POST /telephony/settings/secret` | `calls.configure` | Generates a new webhook secret and returns it **once** |
| `POST /telephony/events` | public, signed | PBX events. See [TELEPHONY.md](TELEPHONY.md) |

## Endpoints (Phase 6)

Amounts are **integer centimes** in requests and responses (`250050` = 2 500,50 DA); the database stores
`DECIMAL(12,2)`. Dates are `YYYY-MM-DD` in the clinic calendar (Africa/Algiers). Every list is limited to the
user's branches; a branch outside the user's scope returns `403`.

### Price list

| Method & path | Permission | Description |
|---|---|---|
| `GET /treatments?search&includeInactive` | `finance.view` | Treatments (code, name, category, price) |
| `POST /treatments`, `PUT/DELETE /treatments/:id` | `finance.configure` | `{ code?, name, category?, price, isActive }`. Codes are upper-cased and unique (`409 errors.treatmentCodeTaken`). Deleting is a soft delete; existing invoices keep their text and prices |

### Invoices

| Method & path | Permission | Description |
|---|---|---|
| `GET /invoices?search&status&payment&patientId&branchId&practitionerId&from&to&page&pageSize` | `finance.view` | Drafts first, then issued/cancelled by date. `payment`: `UNPAID`, `PARTIAL`, `PAID`, `OUTSTANDING` |
| `GET /invoices/totals?…same filters` | `finance.view` | `{ count, invoiced, paid, balance }` over issued invoices |
| `GET /invoices/:id` | `finance.view` | Invoice with lines and payments |
| `GET /invoices/:id/document` | `finance.view` | `{ invoice, issuer }`: the invoice plus the clinic's legal identity (name, address, NIF, NIS, RC, AI) and branch, for the printable page |
| `POST /invoices` | `finance.invoice` | `{ patientId, branchId, practitionerId?, appointmentId?, dueDate?, discount, notes?, lines: [{ treatmentId?, description, quantity, unitPrice, discount }], issue }` (1–50 lines). Totals are computed by the server. `issue: true` issues at once |
| `PUT /invoices/:id` | `finance.invoice` | Drafts only (`409 errors.invoiceNotEditable`); replaces the lines |
| `POST /invoices/:id/issue` | `finance.invoice` | Assigns the next number `F<year>-NNNNN` (gap-free, in the transaction) and the issue date |
| `DELETE /invoices/:id` | `finance.invoice` | Drafts only |
| `POST /invoices/:id/cancel` | `finance.void` | `{ reason }`. Issued invoices with no active payment only (`409 errors.invoiceHasPayments`). The invoice keeps its number |

Errors: `errors.invoiceEmpty`, `errors.discountTooHigh`, `errors.invoicePatientMismatch` (the appointment belongs to
another patient), archived patient or unknown treatment → `400`.

### Payments

| Method & path | Permission | Description |
|---|---|---|
| `GET /payments?search&method&branchId&patientId&from&to&includeVoided&page&pageSize` | `finance.view` | Payments with `sum` of the non-voided ones |
| `POST /payments` | `finance.payment` | `{ invoiceId, amount, method, reference?, paidAt?, note? }`. Methods: `CASH`, `CIB`, `EDAHABIA`, `CCP`, `BANK_TRANSFER`, `CHEQUE`, `OTHER`. The invoice row is locked (`SELECT … FOR UPDATE`): issued only (`errors.invoiceNotIssued`), amount ≤ balance (`409 errors.paymentExceedsBalance`), not in the future (`errors.paymentInFuture`), cash day open for cash payments (`409 errors.cashDayClosed`). Receipt number `R<year>-NNNNN` |
| `POST /payments/:id/void` | `finance.void` | `{ reason }`. Restores the invoice balance; the receipt stays, marked as voided |

These record payments received at the clinic. **No online payment is processed**; CIB and Edahabia are recorded
as methods (terminal at the desk), with an optional transaction reference.

### Expenses

| Method & path | Permission | Description |
|---|---|---|
| `GET /expenses?category&branchId&from&to&page&pageSize` | `finance.expenses` | Expenses with `sum` |
| `POST /expenses`, `PUT /expenses/:id` | `finance.expenses` | `{ branchId, category, description, supplier?, amount, method, reference?, expenseDate }`. Not in the future (`errors.expenseInFuture`); cash expenses need the cash day open |
| `POST /expenses/:id/delete` | `finance.expenses` | `{ reason }` (soft delete, audited) |

### Cash register

| Method & path | Permission | Description |
|---|---|---|
| `GET /cash/day?branchId&date` | `finance.cash` | Movements of the day, totals by method, cash in/out, suggested opening float (last counted amount), closing if any |
| `POST /cash/close` | `finance.cash` | `{ branchId, date, openingCash, counted, note? }`. The server computes `expected = opening + cash in − cash out` and the difference. One closing per branch and day (`409 errors.cashAlreadyClosed`); not for a future day. Once closed, cash payments, voids and cash expenses of that day are refused |
| `GET /cash/closings?branchId&page&pageSize` | `finance.cash` | Closing history |
| `POST /cash/closings/:id/reopen` | `finance.void` | `{ reason }`. Removes the closing; its values stay in the audit log |

### Reports and exports

| Method & path | Permission | Description |
|---|---|---|
| `GET /reports?from&to&branchId&granularity=day\|month` | `reports.activity`, `reports.finance` or `marketing.view` | Up to 366 days. Sections: `activity` (appointments, no-show rate, new/returning patients), `doctors` (per practitioner; amounts only with `reports.finance`), `telephony`, `ai` (need `reports.activity`); `finance` (invoiced, collected, expenses, net, by method, by category, outstanding with aging) needs `reports.finance`; `marketing` (campaign results, opt-outs, new consents) needs `marketing.view`. A section the user may not see is `null` |
| `GET /reports/export?dataset&from&to&branchId&granularity&locale` | `reports.export` + the dataset's permission | CSV (UTF-8 with BOM). `fr`/`ar`: `;` separator and decimal comma, `en`: `,` and `.`. Datasets: `appointments`, `patients`, `doctors`, `revenue`, `invoices`, `payments`, `expenses`, `outstanding`, `marketing`, `telephony`, `ai`. Cells starting with `= + - @` are prefixed with `'` (formula injection). At most 50 000 rows. Each export is audited (`reports.exported`) |

Calls, campaigns and AI figures are clinic-wide (they have no branch). Campaign “booked after” counts recipients who
booked within 30 days of the launch: an indicator, not proof of causality.

PDF: invoices (`/print/invoices/:id`) and reports (`/print/reports`) are print-ready pages rendered by the browser,
which produces the PDF (“Save as PDF”), so Arabic is shaped correctly.

## Endpoints (Phase 7)

Licence errors: `errors.licenseReadOnly` (403, read-only mode), `errors.licenseFeature` (403, option not
licensed), `errors.licenseUserLimit` / `errors.licenseBranchLimit` (403), `errors.maintenance` (503, backup,
restore or update in progress). Read-only mode and maintenance only affect POST/PUT/PATCH/DELETE.

| Method | Path | Permission | Description |
|---|---|---|---|
| GET | `/license/summary` | signed in | mode, reason, usable options, trial end, offline limit, maintenance |
| GET | `/license` | `system.license` | full status (licence, limits and usage, last check, installation ID) |
| POST | `/license/activate` | `system.license` | `{licenseKey}`; `errors.licenseRejected` (issue `licenseReasons.<code>`), `errors.licenseServerUnreachable` (502) |
| POST | `/license/check` | `system.license` | check now |
| GET | `/backups` | `system.backup` | list, automatic backup setting, last automatic backup and error |
| POST | `/backups` | `system.backup` | create a backup (201) |
| PUT | `/backups/settings` | `system.backup` | `{autoDaily}` |
| POST | `/backups/:name/download` | `system.backup` | `{password}` → `application/gzip` (10/min) |
| DELETE | `/backups/:name` | `system.backup` | delete (204) |
| POST | `/backups/:name/restore` | `system.restore` | `{password, confirm: true}` → `{safetyBackup}` (5/min) |
| GET | `/updates` | `system.license` | current version, signed offer and eligibility, state, history |
| POST | `/updates/install` | `system.update` | `{version, password}`: starts the background update (see UPDATES.md) |

## Example (curl)

```bash
B=https://clinic.example.dz/api/v1
curl -c jar -b jar -H 'Content-Type: application/json' -H 'Origin: https://clinic.example.dz' \
     -d '{"email":"admin@clinic.dz","password":"…"}' $B/auth/login
CSRF=$(awk '/dc_csrf/ {print $7}' jar)
curl -b jar "$B/users?page=1&pageSize=20"
curl -b jar -c jar -X POST -H "X-CSRF-Token: $CSRF" -H 'Origin: https://clinic.example.dz' $B/auth/logout
```
