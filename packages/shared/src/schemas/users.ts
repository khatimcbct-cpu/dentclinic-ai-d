import { z } from 'zod';
import { passwordSchema } from './auth.js';
import {
  emailSchema,
  idSchema,
  localeSchema,
  optionalPhone,
  paginationQuerySchema,
  requiredText,
} from './common.js';

const userBase = {
  firstName: requiredText(100),
  lastName: requiredText(100),
  email: emailSchema,
  phone: optionalPhone,
  locale: localeSchema.default('fr'),
  roleIds: z.array(idSchema).min(1, 'errors.roleRequired').max(10),
  allBranches: z.boolean().default(false),
  branchIds: z.array(idSchema).max(50).default([]),
};

const branchRule = (v: { allBranches?: boolean; branchIds?: string[] }) =>
  v.allBranches === true || (v.branchIds?.length ?? 0) > 0;
const branchRuleOpts = { message: 'errors.branchRequired', path: ['branchIds'] };

export const createUserSchema = z
  .object({
    ...userBase,
    password: passwordSchema,
    mustChangePassword: z.boolean().default(true),
  })
  .refine(branchRule, branchRuleOpts);
export type CreateUserInput = z.input<typeof createUserSchema>;

export const updateUserSchema = z.object(userBase).refine(branchRule, branchRuleOpts);
export type UpdateUserInput = z.input<typeof updateUserSchema>;

export const resetUserPasswordSchema = z.object({
  newPassword: passwordSchema,
  mustChangePassword: z.boolean().default(true),
});
export type ResetUserPasswordInput = z.input<typeof resetUserPasswordSchema>;

export const userListQuerySchema = paginationQuerySchema.extend({
  status: z.enum(['active', 'inactive', 'all']).default('active'),
  roleId: idSchema.optional(),
});
export type UserListQuery = z.input<typeof userListQuerySchema>;

export interface UserDto {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  locale: 'fr' | 'ar' | 'en';
  isActive: boolean;
  mustChangePassword: boolean;
  allBranches: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  roles: { id: string; key: string | null; name: string }[];
  branches: { id: string; name: string }[];
}
