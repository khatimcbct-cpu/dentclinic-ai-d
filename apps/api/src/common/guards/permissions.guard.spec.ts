import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PermissionsGuard } from './permissions.guard.js';

function ctx(auth: unknown): ExecutionContext {
  return {
    getHandler: () => () => undefined,
    getClass: () => class {},
    switchToHttp: () => ({ getRequest: () => ({ auth }) }),
  } as unknown as ExecutionContext;
}

describe('PermissionsGuard', () => {
  const reflector = new Reflector();
  const guard = new PermissionsGuard(reflector);

  it('allows routes without required permissions', () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(undefined);
    expect(guard.canActivate(ctx(undefined))).toBe(true);
  });

  it('requires every permission', () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(['users.view', 'users.create']);
    expect(guard.canActivate(ctx({ isSuperAdmin: false, permissions: new Set(['users.view', 'users.create']) }))).toBe(true);
    expect(() => guard.canActivate(ctx({ isSuperAdmin: false, permissions: new Set(['users.view']) }))).toThrow(
      /permission/,
    );
  });

  it('lets the super administrator through', () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(['audit.view']);
    expect(guard.canActivate(ctx({ isSuperAdmin: true, permissions: new Set() }))).toBe(true);
  });

  it('rejects unauthenticated requests on protected routes', () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(['audit.view']);
    expect(() => guard.canActivate(ctx(undefined))).toThrow(/Authentication/);
  });
});
