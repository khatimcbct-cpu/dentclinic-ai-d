import { z } from 'zod';
import { optionalEmail, optionalPhone, optionalText, requiredText, wilayaCodeSchema } from './common.js';

export const branchSchema = z.object({
  name: requiredText(150, 2),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9-]{2,20}$/, 'errors.invalidBranchCode'),
  phone: optionalPhone,
  email: optionalEmail,
  wilayaCode: wilayaCodeSchema,
  commune: optionalText(100),
  address: optionalText(255),
  isActive: z.boolean().default(true),
});
export type BranchInput = z.input<typeof branchSchema>;

export interface BranchDto {
  id: string;
  name: string;
  code: string;
  phone: string | null;
  email: string | null;
  wilayaCode: number | null;
  commune: string | null;
  address: string | null;
  isActive: boolean;
  isMain: boolean;
  userCount: number;
  createdAt: string;
}

export interface WilayaDto {
  code: number;
  nameFr: string;
  nameAr: string;
}
