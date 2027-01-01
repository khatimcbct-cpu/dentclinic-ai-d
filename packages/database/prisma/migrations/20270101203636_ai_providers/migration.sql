-- AlterTable
ALTER TABLE `ai_config` ADD COLUMN `base_url` VARCHAR(255) NULL,
    ADD COLUMN `provider` VARCHAR(20) NOT NULL DEFAULT 'openai';

-- Known providers only (custom = any OpenAI-compatible API at base_url).
ALTER TABLE `ai_config` ADD CONSTRAINT `ai_config_provider_check` CHECK (`provider` IN ('groq', 'gemini', 'openrouter', 'openai', 'custom'));
