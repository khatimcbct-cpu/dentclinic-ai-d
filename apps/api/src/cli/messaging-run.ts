/**
 * Runs one messaging pass and exits:
 *   pnpm messaging:run            (or: node dist/cli/messaging-run.js)
 * Applies the follow-up rules, queues due WhatsApp reminders and sends queued messages
 * (campaigns included), exactly like the in-process worker.
 * Use it from cron where the API process can be suspended when idle (cPanel / Passenger), e.g.
 *   *\/5 * * * * cd ~/dentclinic/api && node dist/cli/messaging-run.js >> ~/dentclinic/storage/messaging.log 2>&1
 * Safe to run alongside the worker: messages are claimed atomically, so none is sent twice.
 */
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module.js';
import { loadConfig } from '../config/env.js';
import { loadEnvFiles } from '../load-env.js';
import { MessagingService } from '../modules/communications/messaging.service.js';

loadEnvFiles();
// This process performs a single pass: no background interval.
const config = loadConfig({ ...process.env, MESSAGING_WORKER: 'false' });
const app = await NestFactory.createApplicationContext(AppModule.forRoot(config), { logger: ['error', 'warn'] });
try {
  const r = await app.get(MessagingService).processDue();
  console.log(
    `${new Date().toISOString()} messaging: ${r.remindersQueued} reminder(s) and ${r.followUpsQueued} follow-up(s) queued, ${r.tasksCreated} task(s) created, ${r.sent} sent, ${r.failed} failed, ${r.retried} to retry, ${r.cancelled} cancelled`,
  );
} catch (e) {
  console.error(`Messaging pass failed: ${(e as Error).message}`);
  process.exitCode = 1;
} finally {
  await app.close();
}
