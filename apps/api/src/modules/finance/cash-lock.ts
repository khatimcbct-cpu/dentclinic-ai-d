import { ERROR_CODES } from '@dentclinic/shared';
import { Errors } from '../../common/errors.js';
import type { Tx } from '../../prisma/prisma.service.js';
import { dbDate } from './finance.util.js';

/** Cash movements of a closed day are locked: the closing must be reopened first. */
export async function assertCashDayOpen(tx: Tx, branchId: string, isoDate: string): Promise<void> {
  const closed = await tx.cashClosing.count({ where: { branchId, date: dbDate(isoDate) } });
  if (closed) throw Errors.conflict(ERROR_CODES.cashDayClosed, `The cash register of ${isoDate} is closed`);
}
