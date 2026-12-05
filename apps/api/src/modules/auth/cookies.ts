import { CSRF_COOKIE, SESSION_COOKIE } from '@dentclinic/shared';
import type { CookieOptions, Response } from 'express';
import type { AppConfig } from '../../config/env.js';

function base(config: AppConfig): CookieOptions {
  return { secure: config.COOKIE_SECURE, sameSite: 'lax', path: '/' };
}

export function setAuthCookies(res: Response, config: AppConfig, token: string, csrfToken: string): void {
  const maxAge = config.SESSION_MAX_HOURS * 3_600_000;
  res.cookie(SESSION_COOKIE, token, { ...base(config), httpOnly: true, maxAge });
  // Readable by the front-end, which echoes it in the X-CSRF-Token header (double submit).
  res.cookie(CSRF_COOKIE, csrfToken, { ...base(config), httpOnly: false, maxAge });
}

export function clearAuthCookies(res: Response, config: AppConfig): void {
  res.clearCookie(SESSION_COOKIE, { ...base(config), httpOnly: true });
  res.clearCookie(CSRF_COOKIE, { ...base(config), httpOnly: false });
}
