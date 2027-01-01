import { Injectable } from '@nestjs/common';

/**
 * Maintenance mode: while an update is being installed or a backup restored, state-changing
 * requests are refused (503) so that the database does not change under the operation. Reading
 * stays possible. Set by the update and backup services; persisted by the update state file
 * across restarts.
 */
@Injectable()
export class MaintenanceService {
  private reasons = new Set<string>();

  begin(reason: string): void {
    this.reasons.add(reason);
  }

  end(reason: string): void {
    this.reasons.delete(reason);
  }

  get active(): string | null {
    return this.reasons.values().next().value ?? null;
  }
}
