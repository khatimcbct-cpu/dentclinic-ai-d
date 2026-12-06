-- CreateTable
CREATE TABLE `sequences` (
    `name` VARCHAR(50) NOT NULL,
    `value` INTEGER NOT NULL DEFAULT 0,
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`name`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `patients` (
    `id` CHAR(36) NOT NULL,
    `file_number` VARCHAR(20) NOT NULL,
    `first_name` VARCHAR(100) NOT NULL,
    `last_name` VARCHAR(100) NOT NULL,
    `first_name_ar` VARCHAR(100) NULL,
    `last_name_ar` VARCHAR(100) NULL,
    `sex` ENUM('MALE', 'FEMALE') NOT NULL,
    `date_of_birth` DATE NULL,
    `phone` VARCHAR(20) NULL,
    `phone_secondary` VARCHAR(20) NULL,
    `email` VARCHAR(191) NULL,
    `wilaya_code` SMALLINT NULL,
    `commune` VARCHAR(100) NULL,
    `address` VARCHAR(255) NULL,
    `preferred_locale` ENUM('fr', 'ar', 'en') NOT NULL DEFAULT 'fr',
    `insurance_type` ENUM('NONE', 'CNAS', 'CASNOS', 'MILITARY', 'PRIVATE', 'OTHER') NOT NULL DEFAULT 'NONE',
    `insurance_number` VARCHAR(30) NULL,
    `guardian_name` VARCHAR(150) NULL,
    `guardian_phone` VARCHAR(20) NULL,
    `source` ENUM('WALK_IN', 'REFERRAL', 'PHONE', 'SOCIAL_MEDIA', 'WEBSITE', 'OTHER') NULL,
    `referred_by` VARCHAR(150) NULL,
    `notes` TEXT NULL,
    `primary_branch_id` CHAR(36) NULL,
    `sms_consent_at` DATETIME(3) NULL,
    `whatsapp_consent_at` DATETIME(3) NULL,
    `privacy_notice_at` DATETIME(3) NULL,
    `archived_at` DATETIME(3) NULL,
    `created_by_id` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `patients_file_number_key`(`file_number`),
    INDEX `patients_last_name_first_name_idx`(`last_name`, `first_name`),
    INDEX `patients_phone_idx`(`phone`),
    INDEX `patients_guardian_phone_idx`(`guardian_phone`),
    INDEX `patients_archived_at_created_at_idx`(`archived_at`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `practitioners` (
    `id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NULL,
    `first_name` VARCHAR(100) NOT NULL,
    `last_name` VARCHAR(100) NOT NULL,
    `specialty` ENUM('GENERAL', 'ORTHODONTICS', 'ENDODONTICS', 'PERIODONTICS', 'ORAL_SURGERY', 'PEDIATRIC', 'PROSTHODONTICS', 'IMPLANTOLOGY', 'OTHER') NOT NULL DEFAULT 'GENERAL',
    `phone` VARCHAR(20) NULL,
    `email` VARCHAR(191) NULL,
    `color` ENUM('blue', 'teal', 'green', 'amber', 'orange', 'rose', 'violet', 'slate') NOT NULL DEFAULT 'blue',
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `deleted_at` DATETIME(3) NULL,

    UNIQUE INDEX `practitioners_user_id_key`(`user_id`),
    INDEX `practitioners_is_active_deleted_at_idx`(`is_active`, `deleted_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `practitioner_branches` (
    `practitioner_id` CHAR(36) NOT NULL,
    `branch_id` CHAR(36) NOT NULL,

    INDEX `practitioner_branches_branch_id_idx`(`branch_id`),
    PRIMARY KEY (`practitioner_id`, `branch_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `rooms` (
    `id` CHAR(36) NOT NULL,
    `branch_id` CHAR(36) NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `deleted_at` DATETIME(3) NULL,

    INDEX `rooms_branch_id_is_active_idx`(`branch_id`, `is_active`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `appointment_types` (
    `id` CHAR(36) NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `duration_minutes` SMALLINT NOT NULL,
    `color` ENUM('blue', 'teal', 'green', 'amber', 'orange', 'rose', 'violet', 'slate') NOT NULL DEFAULT 'blue',
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `deleted_at` DATETIME(3) NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `appointments` (
    `id` CHAR(36) NOT NULL,
    `branch_id` CHAR(36) NOT NULL,
    `patient_id` CHAR(36) NOT NULL,
    `practitioner_id` CHAR(36) NOT NULL,
    `room_id` CHAR(36) NULL,
    `type_id` CHAR(36) NULL,
    `start_at` DATETIME(3) NOT NULL,
    `end_at` DATETIME(3) NOT NULL,
    `status` ENUM('SCHEDULED', 'CONFIRMED', 'ARRIVED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'NO_SHOW') NOT NULL DEFAULT 'SCHEDULED',
    `source` ENUM('FRONT_DESK', 'PHONE', 'WHATSAPP', 'AI_RECEPTIONIST', 'ONLINE') NOT NULL DEFAULT 'FRONT_DESK',
    `reason` VARCHAR(255) NULL,
    `notes` TEXT NULL,
    `cancel_reason` VARCHAR(255) NULL,
    `status_changed_at` DATETIME(3) NULL,
    `created_by_id` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `appointments_practitioner_id_start_at_idx`(`practitioner_id`, `start_at`),
    INDEX `appointments_room_id_start_at_idx`(`room_id`, `start_at`),
    INDEX `appointments_patient_id_start_at_idx`(`patient_id`, `start_at`),
    INDEX `appointments_branch_id_start_at_idx`(`branch_id`, `start_at`),
    INDEX `appointments_status_start_at_idx`(`status`, `start_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `patients` ADD CONSTRAINT `patients_wilaya_code_fkey` FOREIGN KEY (`wilaya_code`) REFERENCES `wilayas`(`code`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `patients` ADD CONSTRAINT `patients_primary_branch_id_fkey` FOREIGN KEY (`primary_branch_id`) REFERENCES `branches`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `patients` ADD CONSTRAINT `patients_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `practitioners` ADD CONSTRAINT `practitioners_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `practitioner_branches` ADD CONSTRAINT `practitioner_branches_practitioner_id_fkey` FOREIGN KEY (`practitioner_id`) REFERENCES `practitioners`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `practitioner_branches` ADD CONSTRAINT `practitioner_branches_branch_id_fkey` FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `rooms` ADD CONSTRAINT `rooms_branch_id_fkey` FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `appointments` ADD CONSTRAINT `appointments_branch_id_fkey` FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `appointments` ADD CONSTRAINT `appointments_patient_id_fkey` FOREIGN KEY (`patient_id`) REFERENCES `patients`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `appointments` ADD CONSTRAINT `appointments_practitioner_id_fkey` FOREIGN KEY (`practitioner_id`) REFERENCES `practitioners`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `appointments` ADD CONSTRAINT `appointments_room_id_fkey` FOREIGN KEY (`room_id`) REFERENCES `rooms`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `appointments` ADD CONSTRAINT `appointments_type_id_fkey` FOREIGN KEY (`type_id`) REFERENCES `appointment_types`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `appointments` ADD CONSTRAINT `appointments_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- Integrity guards not expressible in the Prisma schema.
ALTER TABLE `appointments` ADD CONSTRAINT `appointments_time_range_check` CHECK (`end_at` > `start_at`);
ALTER TABLE `appointment_types` ADD CONSTRAINT `appointment_types_duration_check` CHECK (`duration_minutes` BETWEEN 5 AND 480);
