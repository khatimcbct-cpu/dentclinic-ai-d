import { z } from 'zod';
import { emailSchema, localeSchema, requiredText } from './common.js';

/**
 * Password policy: 10–128 characters, at least one letter and one digit.
 * Length matters more than composition; the upper bound protects the hasher.
 */
export const passwordSchema = z
  .string()
  .min(10, 'errors.passwordTooShort')
  .max(128, 'errors.passwordTooLong')
  .refine((v) => /\p{L}/u.test(v) && /\d/.test(v), 'errors.passwordWeak');

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(128),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1).max(128),
    newPassword: passwordSchema,
  })
  .refine((v) => v.currentPassword !== v.newPassword, {
    message: 'errors.passwordUnchanged',
    path: ['newPassword'],
  });
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export const updateProfileSchema = z.object({
  firstName: requiredText(100),
  lastName: requiredText(100),
  locale: localeSchema,
});
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

export interface SessionUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  locale: 'fr' | 'ar' | 'en';
  roles: { id: string; key: string | null; name: string }[];
  permissions: string[];
  isSuperAdmin: boolean;
  allBranches: boolean;
  branchIds: string[];
  mustChangePassword: boolean;
}

export interface SessionInfo {
  id: string;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
  lastSeenAt: string;
  current: boolean;
}
