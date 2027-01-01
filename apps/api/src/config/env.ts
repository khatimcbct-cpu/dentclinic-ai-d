import { z } from 'zod';

const bool = z
  .enum(['true', 'false', '1', '0', ''])
  .optional()
  .transform((v) => v === 'true' || v === '1');

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
    DATABASE_POOL_SIZE: z.coerce.number().int().min(1).max(100).default(10),
    API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    API_HOST: z.string().default('127.0.0.1'),
    APP_URL: z.url().default('http://localhost:3000'),
    APP_ENCRYPTION_KEY: z.string().optional(),
    COOKIE_SECURE: bool,
    SESSION_MAX_HOURS: z.coerce.number().int().min(1).max(168).default(12),
    SETUP_TOKEN: z.string().optional(),
    STORAGE_DIR: z.string().default('./storage'),
    TRUST_PROXY: z.coerce.number().int().min(0).max(10).default(1),
    SWAGGER_ENABLED: bool,
    LOG_LEVEL: z.enum(['error', 'warn', 'info', 'debug']).default('info'),
    /** Meta Graph API base URL including the API version. Check Meta's changelog when upgrading. */
    WHATSAPP_GRAPH_URL: z.url().default('https://graph.facebook.com/v23.0'),
    /** Background sender for queued WhatsApp messages and reminders (disable to run it elsewhere). */
    MESSAGING_WORKER: z.enum(['true', 'false']).default('true').transform((v) => v === 'true'),
    /** OpenAI-compatible API base URL (chat completions, models, audio transcriptions). */
    OPENAI_BASE_URL: z.url().default('https://api.openai.com/v1'),
    /** Timeout for one AI provider request, in seconds. */
    AI_REQUEST_TIMEOUT: z.coerce.number().int().min(5).max(120).default(30),
    /** Largest voice note accepted for transcription, in megabytes. */
    AI_MAX_AUDIO_MB: z.coerce.number().int().min(1).max(25).default(10),
    /**
     * Licence server address and its Ed25519 public key (base64). In a release package they come
     * from license.json (filled by the software provider). When absent, licensing is not enforced.
     */
    LICENSE_SERVER_URL: z.url().optional(),
    LICENSE_PUBLIC_KEY: z.string().max(200).optional(),
  })
  .superRefine((env, ctx) => {
    if (env.APP_ENCRYPTION_KEY) {
      const key = Buffer.from(env.APP_ENCRYPTION_KEY, 'base64');
      if (key.length !== 32) {
        ctx.addIssue({ code: 'custom', path: ['APP_ENCRYPTION_KEY'], message: 'must be 32 bytes encoded in base64' });
      }
    }
    if (env.NODE_ENV === 'production') {
      if (!env.APP_ENCRYPTION_KEY) {
        ctx.addIssue({ code: 'custom', path: ['APP_ENCRYPTION_KEY'], message: 'is required in production' });
      }
      if (!env.COOKIE_SECURE) {
        ctx.addIssue({ code: 'custom', path: ['COOKIE_SECURE'], message: 'must be true in production (HTTPS is required)' });
      }
    }
    if (!!env.LICENSE_SERVER_URL !== !!env.LICENSE_PUBLIC_KEY) {
      ctx.addIssue({ code: 'custom', path: ['LICENSE_PUBLIC_KEY'], message: 'LICENSE_SERVER_URL and LICENSE_PUBLIC_KEY go together' });
    }
    if (env.SETUP_TOKEN && env.SETUP_TOKEN.length < 24) {
      ctx.addIssue({ code: 'custom', path: ['SETUP_TOKEN'], message: 'must be at least 24 characters' });
    }
  });

export type AppConfig = z.infer<typeof envSchema>;

export const APP_CONFIG = Symbol('APP_CONFIG');

export function loadConfig(source: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment configuration:\n${details}`);
  }
  return parsed.data;
}
