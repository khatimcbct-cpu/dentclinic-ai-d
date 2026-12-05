import { z } from 'zod';
import { PERMISSION_KEYS, type PermissionKey } from '../permissions.js';
import { optionalText, requiredText } from './common.js';

const permissionKeySchema = z.enum(PERMISSION_KEYS as [PermissionKey, ...PermissionKey[]]);

export const createRoleSchema = z.object({
  name: requiredText(100, 2),
  description: optionalText(255),
  permissions: z.array(permissionKeySchema).max(PERMISSION_KEYS.length),
});
export type CreateRoleInput = z.input<typeof createRoleSchema>;

export const updateRoleSchema = createRoleSchema;
export type UpdateRoleInput = z.input<typeof updateRoleSchema>;

export interface RoleDto {
  id: string;
  key: string | null;
  name: string;
  description: string | null;
  isSystem: boolean;
  editable: boolean;
  permissions: string[];
  userCount: number;
}

export interface PermissionDto {
  key: string;
  module: string;
  sensitive: boolean;
}
