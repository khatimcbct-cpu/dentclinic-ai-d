import { config } from 'dotenv';
import path from 'node:path';

/**
 * Loads .env files when present. Variables already defined in the process
 * environment (cPanel, systemd, CI) always win. Search order: the current
 * working directory, the repository root (apps/api/dist → ../../../), then the
 * release root of a packaged build (api/dist → ../../).
 */
export function loadEnvFiles(): void {
  config({
    path: [
      path.resolve(process.cwd(), '.env'),
      path.resolve(import.meta.dirname, '../../../.env'),
      path.resolve(import.meta.dirname, '../../.env'),
    ],
    quiet: true,
  });
}
