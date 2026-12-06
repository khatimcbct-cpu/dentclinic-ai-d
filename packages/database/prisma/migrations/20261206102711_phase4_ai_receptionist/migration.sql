-- AlterTable
ALTER TABLE `messages` ADD COLUMN `ai_generated` BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE `notifications` MODIFY `type` ENUM('MESSAGE_RECEIVED', 'MESSAGE_FAILED', 'AI_HANDOFF', 'AI_BOOKED') NOT NULL;

-- CreateTable
CREATE TABLE `ai_config` (
    `id` INTEGER NOT NULL DEFAULT 1,
    `enabled` BOOLEAN NOT NULL DEFAULT false,
    `api_key_enc` TEXT NULL,
    `model` VARCHAR(100) NULL,
    `transcription_model` VARCHAR(100) NULL,
    `assistant_name` VARCHAR(60) NULL,
    `clinic_instructions` TEXT NULL,
    `whatsapp_auto_reply` BOOLEAN NOT NULL DEFAULT false,
    `transcribe_voice_notes` BOOLEAN NOT NULL DEFAULT false,
    `allow_booking` BOOLEAN NOT NULL DEFAULT true,
    `allow_cancellation` BOOLEAN NOT NULL DEFAULT false,
    `max_replies_per_conversation` SMALLINT NOT NULL DEFAULT 20,
    `daily_reply_limit` INTEGER NOT NULL DEFAULT 300,
    `acknowledged_at` DATETIME(3) NULL,
    `acknowledged_by_id` CHAR(36) NULL,
    `last_test_at` DATETIME(3) NULL,
    `last_test_ok` BOOLEAN NULL,
    `last_test_message` VARCHAR(255) NULL,
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ai_conversations` (
    `id` CHAR(36) NOT NULL,
    `channel` ENUM('WHATSAPP', 'CONSOLE') NOT NULL,
    `status` ENUM('ACTIVE', 'HANDED_OFF', 'CLOSED') NOT NULL DEFAULT 'ACTIVE',
    `patient_id` CHAR(36) NULL,
    `phone` VARCHAR(20) NULL,
    `handoff_reason` VARCHAR(500) NULL,
    `replies` SMALLINT NOT NULL DEFAULT 0,
    `prompt_tokens` INTEGER NOT NULL DEFAULT 0,
    `completion_tokens` INTEGER NOT NULL DEFAULT 0,
    `created_by_id` CHAR(36) NULL,
    `last_activity_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `ai_conversations_phone_last_activity_at_idx`(`phone`, `last_activity_at`),
    INDEX `ai_conversations_status_last_activity_at_idx`(`status`, `last_activity_at`),
    INDEX `ai_conversations_channel_created_at_idx`(`channel`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ai_messages` (
    `id` CHAR(36) NOT NULL,
    `conversation_id` CHAR(36) NOT NULL,
    `role` ENUM('USER', 'ASSISTANT', 'TOOL') NOT NULL,
    `content` TEXT NOT NULL,
    `tool_name` VARCHAR(60) NULL,
    `tool_call_id` VARCHAR(100) NULL,
    `tool_args` JSON NULL,
    `tool_calls` JSON NULL,
    `prompt_tokens` INTEGER NULL,
    `completion_tokens` INTEGER NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `ai_messages_conversation_id_created_at_idx`(`conversation_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `ai_conversations` ADD CONSTRAINT `ai_conversations_patient_id_fkey` FOREIGN KEY (`patient_id`) REFERENCES `patients`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ai_conversations` ADD CONSTRAINT `ai_conversations_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ai_messages` ADD CONSTRAINT `ai_messages_conversation_id_fkey` FOREIGN KEY (`conversation_id`) REFERENCES `ai_conversations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- Single configuration row.
ALTER TABLE `ai_config` ADD CONSTRAINT `ai_config_singleton` CHECK (`id` = 1);
