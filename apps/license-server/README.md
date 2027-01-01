# Licence server

Central licence and update service operated by the software provider (no patient data).
See [documentation/LICENSE_SERVER.md](../../documentation/LICENSE_SERVER.md).

```bash
pnpm --filter @dentclinic/license-server migrate:dev   # development database (LICENSE_DATABASE_URL)
pnpm --filter @dentclinic/license-server build && pnpm --filter @dentclinic/license-server start
pnpm --filter @dentclinic/license-server test          # unit
pnpm --filter @dentclinic/license-server test:e2e      # LICENSE_TEST_DATABASE_URL
infrastructure/scripts/build-license-server.sh         # package for cPanel / VPS
```
