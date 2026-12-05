import type { Request } from 'express';
import type { PermissionKey } from '@dentclinic/shared';

export interface AuthContext {
  sessionId: string;
  user: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    locale: 'fr' | 'ar' | 'en';
    allBranches: boolean;
    mustChangePassword: boolean;
  };
  roles: { id: string; key: string | null; name: string }[];
  permissions: Set<PermissionKey>;
  isSuperAdmin: boolean;
  branchIds: string[];
}

export interface RequestMeta {
  ipAddress: string | null;
  userAgent: string | null;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

export function requestMeta(req: Request): RequestMeta {
  const ua = req.get('user-agent');
  return {
    ipAddress: req.ip ? req.ip.replace(/^::ffff:/, '').slice(0, 45) : null,
    userAgent: ua ? ua.slice(0, 255) : null,
  };
}
