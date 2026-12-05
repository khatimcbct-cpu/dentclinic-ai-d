# License server (Phase 7)

Central service operated by the software provider. **Not implemented yet** — planned for Phase 7.

Scope (see `documentation/ARCHITECTURE.md`):

- clinic registrations and installation IDs (each installation already generates a UUID
  `installation_id`, visible in *Paramètres*);
- licence issuance, validation and expiry, signed licence tokens (Ed25519) verified offline by
  each installation, with a temporary offline grace period;
- software versions and signed update packages.

Hard rule: this service never receives patient records, medical data, documents or any
identifiable health information. Installations only send their installation ID, licence key,
software version and technical status.
