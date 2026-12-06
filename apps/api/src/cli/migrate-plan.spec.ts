import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { checksum, planMigrations, readMigrations, type AppliedMigration } from '@dentclinic/database/migrate';

const dir = path.resolve(import.meta.dirname, '../../../../packages/database/prisma/migrations');
const m = (name: string, sql = `-- ${name}`) => ({ name, sql, checksum: checksum(sql) });
const done = (name: string, sum: string): AppliedMigration => ({
  migration_name: name,
  checksum: sum,
  finished_at: new Date(),
  rolled_back_at: null,
});

describe('migration runner', () => {
  it('computes the same checksum as Prisma (SHA-256 of the file)', () => {
    const phase4 = readMigrations(dir).find((x) => x.name === '20261206102711_phase4_ai_receptionist');
    // Value recorded by `prisma migrate deploy` in _prisma_migrations.
    expect(phase4?.checksum).toBe('e116df3948274ba9345eb6c53f50159abaac3e46d1ee8a599cc4a22362538299');
  });

  it('reads migrations in name order and ignores migration_lock.toml', () => {
    const names = readMigrations(dir).map((x) => x.name);
    expect(names.length).toBeGreaterThanOrEqual(5);
    expect([...names].sort()).toEqual(names);
    expect(names).not.toContain('migration_lock.toml');
  });

  it('plans only migrations that are not applied yet', () => {
    const local = [m('001_a'), m('002_b'), m('003_c')];
    const plan = planMigrations(local, [done('001_a', local[0]!.checksum)]);
    expect(plan.pending.map((x) => x.name)).toEqual(['002_b', '003_c']);
    expect(plan.failed).toEqual([]);
  });

  it('reports failed, modified and unknown migrations', () => {
    const local = [m('001_a'), m('002_b')];
    const plan = planMigrations(local, [
      done('001_a', 'other-checksum'),
      { migration_name: '002_b', checksum: local[1]!.checksum, finished_at: null, rolled_back_at: null },
      done('000_old', 'x'),
    ]);
    expect(plan.modified).toEqual(['001_a']);
    expect(plan.failed).toEqual(['002_b']);
    expect(plan.pending).toEqual([]);
    expect(plan.unknown).toEqual(['000_old']);
  });

  it('re-applies a migration that was rolled back', () => {
    const local = [m('001_a')];
    const plan = planMigrations(local, [
      { migration_name: '001_a', checksum: local[0]!.checksum, finished_at: null, rolled_back_at: new Date() },
    ]);
    expect(plan.pending.map((x) => x.name)).toEqual(['001_a']);
    expect(plan.failed).toEqual([]);
  });
});
