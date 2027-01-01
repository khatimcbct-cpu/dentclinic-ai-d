import { Inject, Injectable, Logger, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';
import { MessagingService } from './messaging.service.js';

const INTERVAL_MS = 60_000;

/**
 * In-process scheduler: every minute, queues due reminders and sends queued messages.
 * Safe with several API processes (messages are claimed atomically). On shared hosting
 * the process may be suspended when idle; see CPANEL_DEPLOYMENT.md for the cron fallback.
 */
@Injectable()
export class MessagingWorker implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(MessagingWorker.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly messaging: MessagingService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  onApplicationBootstrap(): void {
    if (!this.config.MESSAGING_WORKER || this.config.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.tick(), INTERVAL_MS);
    this.timer.unref();
  }

  onApplicationShutdown(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private async tick(): Promise<void> {
    try {
      const r = await this.messaging.processDue();
      if (r.sent || r.failed || r.remindersQueued || r.followUpsQueued || r.tasksCreated) {
        this.logger.log(
          `Messaging: ${r.remindersQueued} reminder(s) and ${r.followUpsQueued} follow-up(s) queued, ${r.tasksCreated} task(s) created, ${r.sent} sent, ${r.failed} failed, ${r.retried} to retry`,
        );
      }
    } catch (e) {
      this.logger.error(`Messaging pass failed: ${(e as Error).message}`);
    }
  }
}
