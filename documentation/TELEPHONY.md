# Telephony (IP PBX integration)

DentClinic does not place or record calls. It keeps a **call log** and turns missed calls into call-back tasks.
Calls reach the log in two ways:

- **By hand:** *Appels › Noter un appel* (permission `calls.log`).
- **From the clinic's IP PBX** (Asterisk, FreePBX, Issabel, 3CX, Yeastar…): the PBX posts one JSON event at the
  end of each call to `POST /api/v1/telephony/events`.

Only the number, direction, status, start time, duration and extension are received and stored. No audio,
recording or call content is ever received.

## Enabling

1. *Administration › Téléphonie*: generate the secret and copy it at once. It is stored encrypted
   (AES-256-GCM, `APP_ENCRYPTION_KEY`) and never shown again. Regenerating it invalidates the old one.
2. Tick *Accepter les événements du standard* and save. Until then, events are refused with
   `403 errors.telephonyDisabled`.
3. Configure the PBX as below. The site must use HTTPS.

## Event format

```json
{ "callId": "1712345678.42", "direction": "inbound", "status": "missed", "phone": "0550123456",
  "startedAt": "2027-01-10T09:15:00+01:00", "durationSec": 0, "extension": "201" }
```

| Field | Required | Notes |
|---|---|---|
| `callId` | yes | Unique per call (Asterisk `UNIQUEID`/`LINKEDID`). Sending the same ID again updates the same log entry, so retries are safe |
| `direction` | yes | `inbound` / `outbound` (case-insensitive) |
| `status` | yes | `answered`, `missed` (`no answer`, `noanswer`, `cancel` also mean missed), `busy`, `failed`, `voicemail` |
| `phone` | yes | The other party: `0550…`, `+213…`, `00213…`, spaces and dashes allowed |
| `startedAt` | no | ISO 8601; defaults to the time of receipt |
| `durationSec` | no | 0–86400 |
| `extension` | no | Internal extension, up to 20 characters |

Response: `200 { "received": true, "id": "<call log id>" }`. Errors: `401 errors.telephonySignature`,
`400 errors.validation`, `403 errors.telephonyDisabled`.

## Authentication

Preferred: **HMAC-SHA256 signature** of `<timestamp>.<raw body>` with the secret.

```bash
BODY='{"callId":"1712345678.42","direction":"inbound","status":"missed","phone":"0550123456"}'
TS=$(date +%s)
SIG=$(printf '%s.%s' "$TS" "$BODY" | openssl dgst -sha256 -hmac "$DENTCLINIC_SECRET" -hex | sed 's/^.* //')
curl -sS -X POST 'https://clinic.example.dz/api/v1/telephony/events' \
  -H 'Content-Type: application/json' \
  -H "X-DentClinic-Timestamp: $TS" \
  -H "X-DentClinic-Signature: sha256=$SIG" \
  --data "$BODY"
```

The timestamp must be within 5 minutes of the server clock. If the PBX can only send a fixed header (some
3CX/Yeastar webhook features), use `Authorization: Bearer <secret>` instead.

## Asterisk / FreePBX example

Save the script above as `/usr/local/bin/dentclinic-call.sh` taking `callId direction status phone duration
extension` as arguments (keep the secret in a root-only file, not in the dialplan), then call it from the
hang-up handler:

```
exten => h,1,System(/usr/local/bin/dentclinic-call.sh "${UNIQUEID}" inbound "${DIALSTATUS}" "${CALLERID(num)}" "${CDR(billsec)}" "${CDR(dstchannel)}" &)
```

`DIALSTATUS` values `ANSWER`, `NOANSWER`, `CANCEL`, `BUSY` and `CHANUNAVAIL` should be mapped to `answered`,
`missed`, `missed`, `busy` and `failed` in the script.

## What happens with an event

- The number is matched to a patient only when **exactly one** active patient has it (main or WhatsApp
  number); otherwise the call stays unassigned and shows the number.
- **Missed inbound call** and *Créer une tâche « Rappeler »* enabled: one `CALL_BACK` task (due now) and a
  `MISSED_CALL` notification for users with `followups.manage`. The same call never creates two tasks.
- **Answered outbound call** to a number with open `CALL_BACK` tasks: those tasks are closed automatically.
- *Dernier événement reçu* on the settings page shows that the PBX reaches the server.
