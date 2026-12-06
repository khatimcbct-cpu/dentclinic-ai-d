-- CreateTable
CREATE TABLE `whatsapp_config` (
    `id` TINYINT NOT NULL DEFAULT 1,
    `enabled` BOOLEAN NOT NULL DEFAULT false,
    `phone_number_id` VARCHAR(30) NULL,
    `business_account_id` VARCHAR(30) NULL,
    `display_phone` VARCHAR(30) NULL,
    `access_token_enc` TEXT NULL,
    `app_secret_enc` TEXT NULL,
    `webhook_verify_token_enc` TEXT NULL,
    `reminders_enabled` BOOLEAN NOT NULL DEFAULT false,
    `reminder_hours_before` SMALLINT NOT NULL DEFAULT 24,
    `auto_confirmation` BOOLEAN NOT NULL DEFAULT false,
    `auto_cancellation` BOOLEAN NOT NULL DEFAULT false,
    `last_test_at` DATETIME(3) NULL,
    `last_test_ok` BOOLEAN NULL,
    `last_test_message` VARCHAR(255) NULL,
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `message_templates` (
    `id` CHAR(36) NOT NULL,
    `purpose` ENUM('APPOINTMENT_CONFIRMATION', 'APPOINTMENT_REMINDER', 'APPOINTMENT_CANCELLATION') NOT NULL,
    `locale` ENUM('fr', 'ar', 'en') NOT NULL,
    `provider_name` VARCHAR(512) NOT NULL,
    `language_code` VARCHAR(10) NOT NULL,
    `body` TEXT NOT NULL,
    `variables` JSON NOT NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `message_templates_purpose_locale_key`(`purpose`, `locale`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `messages` (
    `id` CHAR(36) NOT NULL,
    `patient_id` CHAR(36) NULL,
    `appointment_id` CHAR(36) NULL,
    `template_id` CHAR(36) NULL,
    `channel` ENUM('WHATSAPP', 'PHONE', 'IN_PERSON', 'OTHER') NOT NULL,
    `direction` ENUM('INBOUND', 'OUTBOUND') NOT NULL,
    `purpose` ENUM('APPOINTMENT_CONFIRMATION', 'APPOINTMENT_REMINDER', 'APPOINTMENT_CANCELLATION') NULL,
    `status` ENUM('QUEUED', 'SENDING', 'SENT', 'DELIVERED', 'READ', 'FAILED', 'CANCELLED', 'RECEIVED', 'LOGGED') NOT NULL,
    `phone` VARCHAR(20) NULL,
    `body` TEXT NOT NULL,
    `template_params` JSON NULL,
    `provider_message_id` VARCHAR(128) NULL,
    `error_code` VARCHAR(50) NULL,
    `error_message` VARCHAR(500) NULL,
    `attempts` SMALLINT NOT NULL DEFAULT 0,
    `dedupe_key` VARCHAR(120) NULL,
    `scheduled_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `sent_at` DATETIME(3) NULL,
    `delivered_at` DATETIME(3) NULL,
    `read_at` DATETIME(3) NULL,
    `failed_at` DATETIME(3) NULL,
    `created_by_id` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `messages_provider_message_id_key`(`provider_message_id`),
    UNIQUE INDEX `messages_dedupe_key_key`(`dedupe_key`),
    INDEX `messages_patient_id_created_at_idx`(`patient_id`, `created_at`),
    INDEX `messages_phone_created_at_idx`(`phone`, `created_at`),
    INDEX `messages_status_scheduled_at_idx`(`status`, `scheduled_at`),
    INDEX `messages_channel_direction_created_at_idx`(`channel`, `direction`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `notifications` (
    `id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `type` ENUM('MESSAGE_RECEIVED', 'MESSAGE_FAILED') NOT NULL,
    `params` JSON NOT NULL,
    `link` VARCHAR(255) NULL,
    `read_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `notifications_user_id_read_at_created_at_idx`(`user_id`, `read_at`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `messages` ADD CONSTRAINT `messages_patient_id_fkey` FOREIGN KEY (`patient_id`) REFERENCES `patients`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `messages` ADD CONSTRAINT `messages_appointment_id_fkey` FOREIGN KEY (`appointment_id`) REFERENCES `appointments`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `messages` ADD CONSTRAINT `messages_template_id_fkey` FOREIGN KEY (`template_id`) REFERENCES `message_templates`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `messages` ADD CONSTRAINT `messages_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `notifications` ADD CONSTRAINT `notifications_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- Single-row configuration, as for clinic_settings.
ALTER TABLE `whatsapp_config` ADD CONSTRAINT `whatsapp_config_single_row` CHECK (`id` = 1);
