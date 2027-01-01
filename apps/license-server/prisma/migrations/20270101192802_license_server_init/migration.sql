-- CreateTable
CREATE TABLE `admins` (
    `id` CHAR(36) NOT NULL,
    `email` VARCHAR(190) NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `password_hash` VARCHAR(255) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `last_login_at` DATETIME(3) NULL,

    UNIQUE INDEX `admins_email_key`(`email`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `admin_sessions` (
    `id` CHAR(36) NOT NULL,
    `token_hash` CHAR(64) NOT NULL,
    `admin_id` CHAR(36) NOT NULL,
    `ip` VARCHAR(45) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `expires_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `admin_sessions_token_hash_key`(`token_hash`),
    INDEX `admin_sessions_admin_id_idx`(`admin_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `clinics` (
    `id` CHAR(36) NOT NULL,
    `name` VARCHAR(200) NOT NULL,
    `contact_name` VARCHAR(120) NULL,
    `phone` VARCHAR(30) NULL,
    `email` VARCHAR(190) NULL,
    `wilaya_code` SMALLINT NULL,
    `notes` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `clinics_name_idx`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `licenses` (
    `id` CHAR(36) NOT NULL,
    `clinic_id` CHAR(36) NOT NULL,
    `key_hash` CHAR(64) NOT NULL,
    `key_hint` VARCHAR(4) NOT NULL,
    `plan` ENUM('LIFETIME', 'SUBSCRIPTION') NOT NULL,
    `status` ENUM('ACTIVE', 'SUSPENDED', 'REVOKED') NOT NULL DEFAULT 'ACTIVE',
    `status_reason` VARCHAR(500) NULL,
    `features` JSON NOT NULL,
    `max_users` INTEGER NULL,
    `max_branches` INTEGER NULL,
    `max_installations` INTEGER NOT NULL DEFAULT 1,
    `expires_at` DATETIME(3) NULL,
    `maintenance_until` DATETIME(3) NULL,
    `notes` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `licenses_key_hash_key`(`key_hash`),
    INDEX `licenses_clinic_id_idx`(`clinic_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `installations` (
    `id` CHAR(36) NOT NULL,
    `license_id` CHAR(36) NOT NULL,
    `installation_id` CHAR(36) NOT NULL,
    `host` VARCHAR(253) NULL,
    `version` VARCHAR(20) NOT NULL,
    `mode` VARCHAR(20) NOT NULL,
    `status` JSON NOT NULL,
    `first_seen_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `last_seen_at` DATETIME(3) NOT NULL,
    `deactivated_at` DATETIME(3) NULL,

    INDEX `installations_license_id_installation_id_idx`(`license_id`, `installation_id`),
    INDEX `installations_last_seen_at_idx`(`last_seen_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `releases` (
    `id` CHAR(36) NOT NULL,
    `version` VARCHAR(20) NOT NULL,
    `file_name` VARCHAR(200) NOT NULL,
    `sha256` CHAR(64) NOT NULL,
    `size` BIGINT NOT NULL,
    `notes` TEXT NOT NULL,
    `published_at` DATETIME(3) NOT NULL,
    `manifest` TEXT NOT NULL,
    `signature` VARCHAR(200) NOT NULL,
    `is_published` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `releases_version_key`(`version`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `audit_logs` (
    `id` CHAR(36) NOT NULL,
    `admin_id` CHAR(36) NULL,
    `action` VARCHAR(60) NOT NULL,
    `target` VARCHAR(120) NULL,
    `details` JSON NULL,
    `ip` VARCHAR(45) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `audit_logs_created_at_idx`(`created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `system_state` (
    `key` VARCHAR(100) NOT NULL,
    `value` TEXT NOT NULL,
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `admin_sessions` ADD CONSTRAINT `admin_sessions_admin_id_fkey` FOREIGN KEY (`admin_id`) REFERENCES `admins`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `licenses` ADD CONSTRAINT `licenses_clinic_id_fkey` FOREIGN KEY (`clinic_id`) REFERENCES `clinics`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `installations` ADD CONSTRAINT `installations_license_id_fkey` FOREIGN KEY (`license_id`) REFERENCES `licenses`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- Integrity checks (not expressible in the Prisma schema).
ALTER TABLE `licenses`
  ADD CONSTRAINT `licenses_limits_check` CHECK (`max_installations` >= 1 AND (`max_users` IS NULL OR `max_users` >= 1) AND (`max_branches` IS NULL OR `max_branches` >= 1)),
  ADD CONSTRAINT `licenses_subscription_check` CHECK (`plan` <> 'SUBSCRIPTION' OR `expires_at` IS NOT NULL);
ALTER TABLE `releases` ADD CONSTRAINT `releases_size_check` CHECK (`size` > 0);
