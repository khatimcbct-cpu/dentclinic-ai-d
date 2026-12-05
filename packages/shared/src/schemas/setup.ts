import { z } from 'zod';
import { passwordSchema } from './auth.js';
import {
  emailSchema,
  localeSchema,
  optionalEmail,
  optionalPhone,
  optionalText,
  requiredText,
  wilayaCodeSchema,
} from './common.js';

export const setupSchema = z.object({
  setupToken: z.string().trim().min(16).max(256),
  locale: localeSchema,
  clinic: z.object({
    name: requiredText(150, 2),
    phone: optionalPhone,
    email: optionalEmail,
    wilayaCode: wilayaCodeSchema,
    commune: optionalText(100),
    address: optionalText(255),
  }),
  admin: z.object({
    firstName: requiredText(100),
    lastName: requiredText(100),
    email: emailSchema,
    password: passwordSchema,
  }),
});
export type SetupInput = z.input<typeof setupSchema>;

export interface SetupStatus {
  setupRequired: boolean;
}
