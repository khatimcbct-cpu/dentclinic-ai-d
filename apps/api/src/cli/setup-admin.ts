/**
 * Server-side alternative to the setup wizard:
 *   pnpm setup:admin
 * Creates the clinic profile, main branch and first Super Administrator.
 * Only works while no account exists. Shell access to the server replaces the setup token.
 *
 * Non-interactive use (e.g. provisioning scripts): set SETUP_CLINIC_NAME, SETUP_ADMIN_EMAIL,
 * SETUP_ADMIN_FIRST_NAME, SETUP_ADMIN_LAST_NAME and SETUP_ADMIN_PASSWORD.
 */
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { setupSchema } from '@dentclinic/shared';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { AppModule } from '../app.module.js';
import { loadConfig } from '../config/env.js';
import { loadEnvFiles } from '../load-env.js';
import { SetupService } from '../modules/setup/setup.service.js';

async function ask(question: string, envKey: string, hidden = false): Promise<string> {
  const fromEnv = process.env[envKey];
  if (fromEnv) return fromEnv;
  const rl = createInterface({ input: stdin, output: stdout, terminal: true });
  if (hidden) {
    // Mask typed characters.
    const write = (rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput.bind(rl);
    (rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput = (s: string) =>
      write(s.startsWith(question) ? s : '*'.repeat(s.length));
  }
  const answer = await rl.question(question);
  rl.close();
  if (hidden) stdout.write('\n');
  return answer.trim();
}

loadEnvFiles();
const config = loadConfig();
const app = await NestFactory.createApplicationContext(AppModule.forRoot(config), { logger: ['error', 'warn'] });
try {
  const setup = app.get(SetupService);
  if (!(await setup.isSetupRequired())) {
    console.error('Setup has already been completed. Use the web interface to manage users.');
    process.exitCode = 1;
  } else {
    const input = {
      setupToken: 'cli-'.padEnd(32, 'x'),
      locale: (process.env['SETUP_LOCALE'] as 'fr' | 'ar' | 'en' | undefined) ?? 'fr',
      clinic: { name: await ask('Clinic name: ', 'SETUP_CLINIC_NAME') },
      admin: {
        firstName: await ask('Administrator first name: ', 'SETUP_ADMIN_FIRST_NAME'),
        lastName: await ask('Administrator last name: ', 'SETUP_ADMIN_LAST_NAME'),
        email: await ask('Administrator e-mail: ', 'SETUP_ADMIN_EMAIL'),
        password: await ask('Password (min. 10 characters, letters and digits): ', 'SETUP_ADMIN_PASSWORD', true),
      },
    };
    const parsed = setupSchema.safeParse(input);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) console.error(`- ${issue.path.join('.')}: ${issue.message}`);
      process.exitCode = 1;
    } else {
      const { setupToken: _ignored, ...data } = parsed.data;
      const user = await setup.createInstallation(data, { ipAddress: null, userAgent: 'cli/setup-admin' });
      console.log(`Super Administrator created: ${user.email}`);
    }
  }
} finally {
  await app.close();
}
