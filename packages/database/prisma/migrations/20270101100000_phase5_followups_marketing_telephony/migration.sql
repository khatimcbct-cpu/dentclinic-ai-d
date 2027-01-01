-- DropIndex
DROP INDEX `message_templates_purpose_locale_key` ON `message_templates`;

-- AlterTable
ALTER TABLE `message_templates` MODIFY `purpose` ENUM('APPOINTMENT_CONFIRMATION', 'APPOINTMENT_REMINDER', 'APPOINTMENT_CANCELLATION', 'FOLLOW_UP', 'RECALL', 'NO_SHOW', 'MARKETING') NOT NULL;

-- AlterTable
ALTER TABLE `messages` ADD COLUMN `campaign_id` CHAR(36) NULL,
    ADD COLUMN `follow_up_rule_id` CHAR(36) NULL,
    MODIFY `purpose` ENUM('APPOINTMENT_CONFIRMATION', 'APPOINTMENT_REMINDER', 'APPOINTMENT_CANCELLATION', 'FOLLOW_UP', 'RECALL', 'NO_SHOW', 'MARKETING') NULL;

-- AlterTable
ALTER TABLE `notifications` MODIFY `type` ENUM('MESSAGE_RECEIVED', 'MESSAGE_FAILED', 'AI_HANDOFF', 'AI_BOOKED', 'MISSED_CALL', 'TASK_ASSIGNED') NOT NULL;

-- AlterTable
ALTER TABLE `patients` ADD COLUMN `marketing_consent_at` DATETIME(3) NULL;

-- CreateTable
CREATE TABLE `follow_up_rules` (
    `id` CHAR(36) NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `trigger` ENUM('AFTER_COMPLETED', 'NO_SHOW', 'RECALL') NOT NULL,
    `delay_days` SMALLINT NOT NULL,
    `appointment_type_id` CHAR(36) NULL,
    `action` ENUM('WHATSAPP', 'TASK', 'WHATSAPP_OR_TASK') NOT NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `follow_up_tasks` (
    `id` CHAR(36) NOT NULL,
    `type` ENUM('CALL_BACK', 'FOLLOW_UP', 'RECALL', 'NO_SHOW', 'OTHER') NOT NULL,
    `status` ENUM('OPEN', 'DONE', 'CANCELLED') NOT NULL DEFAULT 'OPEN',
    `title` VARCHAR(200) NOT NULL,
    `patient_id` CHAR(36) NULL,
    `phone` VARCHAR(20) NULL,
    `appointment_id` CHAR(36) NULL,
    `rule_id` CHAR(36) NULL,
    `call_log_id` CHAR(36) NULL,
    `due_at` DATETIME(3) NOT NULL,
    `assigned_to_id` CHAR(36) NULL,
    `outcome` VARCHAR(500) NULL,
    `dedupe_key` VARCHAR(120) NULL,
    `completed_at` DATETIME(3) NULL,
    `completed_by_id` CHAR(36) NULL,
    `created_by_id` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `follow_up_tasks_dedupe_key_key`(`dedupe_key`),
    INDEX `follow_up_tasks_status_due_at_idx`(`status`, `due_at`),
    INDEX `follow_up_tasks_patient_id_created_at_idx`(`patient_id`, `created_at`),
    INDEX `follow_up_tasks_assigned_to_id_status_idx`(`assigned_to_id`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `campaigns` (
    `id` CHAR(36) NOT NULL,
    `name` VARCHAR(150) NOT NULL,
    `template_id` CHAR(36) NULL,
    `segment` JSON NOT NULL,
    `status` ENUM('DRAFT', 'SENDING', 'COMPLETED', 'CANCELLED') NOT NULL DEFAULT 'DRAFT',
    `scheduled_at` DATETIME(3) NULL,
    `recipient_count` INTEGER NOT NULL DEFAULT 0,
    `started_at` DATETIME(3) NULL,
    `completed_at` DATETIME(3) NULL,
    `cancelled_at` DATETIME(3) NULL,
    `created_by_id` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `campaigns_status_created_at_idx`(`status`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `call_logs` (
    `id` CHAR(36) NOT NULL,
    `direction` ENUM('INBOUND', 'OUTBOUND') NOT NULL,
    `status` ENUM('ANSWERED', 'MISSED', 'BUSY', 'FAILED', 'VOICEMAIL') NOT NULL,
    `source` ENUM('MANUAL', 'PBX') NOT NULL,
    `phone` VARCHAR(20) NOT NULL,
    `patient_id` CHAR(36) NULL,
    `started_at` DATETIME(3) NOT NULL,
    `duration_sec` INTEGER NOT NULL DEFAULT 0,
    `extension` VARCHAR(30) NULL,
    `note` VARCHAR(1000) NULL,
    `provider_call_id` VARCHAR(128) NULL,
    `handled_by_id` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `call_logs_provider_call_id_key`(`provider_call_id`),
    INDEX `call_logs_started_at_idx`(`started_at`),
    INDEX `call_logs_patient_id_started_at_idx`(`patient_id`, `started_at`),
    INDEX `call_logs_status_started_at_idx`(`status`, `started_at`),
    INDEX `call_logs_phone_started_at_idx`(`phone`, `started_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `telephony_config` (
    `id` TINYINT NOT NULL DEFAULT 1,
    `enabled` BOOLEAN NOT NULL DEFAULT false,
    `webhook_secret_enc` TEXT NULL,
    `create_missed_call_tasks` BOOLEAN NOT NULL DEFAULT true,
    `last_event_at` DATETIME(3) NULL,
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `message_templates_purpose_locale_idx` ON `message_templates`(`purpose`, `locale`);

-- CreateIndex
CREATE INDEX `messages_campaign_id_status_idx` ON `messages`(`campaign_id`, `status`);

-- AddForeignKey
ALTER TABLE `messages` ADD CONSTRAINT `messages_campaign_id_fkey` FOREIGN KEY (`campaign_id`) REFERENCES `campaigns`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `messages` ADD CONSTRAINT `messages_follow_up_rule_id_fkey` FOREIGN KEY (`follow_up_rule_id`) REFERENCES `follow_up_rules`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `follow_up_rules` ADD CONSTRAINT `follow_up_rules_appointment_type_id_fkey` FOREIGN KEY (`appointment_type_id`) REFERENCES `appointment_types`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `follow_up_tasks` ADD CONSTRAINT `follow_up_tasks_patient_id_fkey` FOREIGN KEY (`patient_id`) REFERENCES `patients`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `follow_up_tasks` ADD CONSTRAINT `follow_up_tasks_appointment_id_fkey` FOREIGN KEY (`appointment_id`) REFERENCES `appointments`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `follow_up_tasks` ADD CONSTRAINT `follow_up_tasks_rule_id_fkey` FOREIGN KEY (`rule_id`) REFERENCES `follow_up_rules`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `follow_up_tasks` ADD CONSTRAINT `follow_up_tasks_call_log_id_fkey` FOREIGN KEY (`call_log_id`) REFERENCES `call_logs`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `follow_up_tasks` ADD CONSTRAINT `follow_up_tasks_assigned_to_id_fkey` FOREIGN KEY (`assigned_to_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `follow_up_tasks` ADD CONSTRAINT `follow_up_tasks_completed_by_id_fkey` FOREIGN KEY (`completed_by_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `follow_up_tasks` ADD CONSTRAINT `follow_up_tasks_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `campaigns` ADD CONSTRAINT `campaigns_template_id_fkey` FOREIGN KEY (`template_id`) REFERENCES `message_templates`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `campaigns` ADD CONSTRAINT `campaigns_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `call_logs` ADD CONSTRAINT `call_logs_patient_id_fkey` FOREIGN KEY (`patient_id`) REFERENCES `patients`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `call_logs` ADD CONSTRAINT `call_logs_handled_by_id_fkey` FOREIGN KEY (`handled_by_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

