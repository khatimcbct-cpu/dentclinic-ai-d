-- CreateTable
CREATE TABLE `treatments` (
    `id` CHAR(36) NOT NULL,
    `code` VARCHAR(20) NULL,
    `name` VARCHAR(150) NOT NULL,
    `category` VARCHAR(80) NULL,
    `price` DECIMAL(12, 2) NOT NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `deleted_at` DATETIME(3) NULL,

    UNIQUE INDEX `treatments_code_key`(`code`),
    INDEX `treatments_is_active_deleted_at_idx`(`is_active`, `deleted_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `invoices` (
    `id` CHAR(36) NOT NULL,
    `number` VARCHAR(20) NULL,
    `status` ENUM('DRAFT', 'ISSUED', 'CANCELLED') NOT NULL DEFAULT 'DRAFT',
    `patient_id` CHAR(36) NOT NULL,
    `branch_id` CHAR(36) NOT NULL,
    `practitioner_id` CHAR(36) NULL,
    `appointment_id` CHAR(36) NULL,
    `issue_date` DATE NULL,
    `due_date` DATE NULL,
    `subtotal` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `discount` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `total` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `paid_amount` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `notes` VARCHAR(1000) NULL,
    `cancel_reason` VARCHAR(255) NULL,
    `cancelled_at` DATETIME(3) NULL,
    `cancelled_by_id` CHAR(36) NULL,
    `issued_at` DATETIME(3) NULL,
    `issued_by_id` CHAR(36) NULL,
    `created_by_id` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `invoices_number_key`(`number`),
    INDEX `invoices_status_issue_date_idx`(`status`, `issue_date`),
    INDEX `invoices_patient_id_created_at_idx`(`patient_id`, `created_at`),
    INDEX `invoices_branch_id_issue_date_idx`(`branch_id`, `issue_date`),
    INDEX `invoices_practitioner_id_issue_date_idx`(`practitioner_id`, `issue_date`),
    INDEX `invoices_appointment_id_idx`(`appointment_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `invoice_lines` (
    `id` CHAR(36) NOT NULL,
    `invoice_id` CHAR(36) NOT NULL,
    `treatment_id` CHAR(36) NULL,
    `position` SMALLINT NOT NULL,
    `description` VARCHAR(200) NOT NULL,
    `quantity` SMALLINT NOT NULL DEFAULT 1,
    `unit_price` DECIMAL(12, 2) NOT NULL,
    `discount` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `total` DECIMAL(12, 2) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `invoice_lines_invoice_id_position_idx`(`invoice_id`, `position`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `payments` (
    `id` CHAR(36) NOT NULL,
    `number` VARCHAR(20) NOT NULL,
    `invoice_id` CHAR(36) NOT NULL,
    `patient_id` CHAR(36) NOT NULL,
    `branch_id` CHAR(36) NOT NULL,
    `amount` DECIMAL(12, 2) NOT NULL,
    `method` ENUM('CASH', 'CIB', 'EDAHABIA', 'CCP', 'BANK_TRANSFER', 'CHEQUE', 'OTHER') NOT NULL,
    `reference` VARCHAR(100) NULL,
    `paid_at` DATETIME(3) NOT NULL,
    `note` VARCHAR(255) NULL,
    `received_by_id` CHAR(36) NULL,
    `voided_at` DATETIME(3) NULL,
    `voided_by_id` CHAR(36) NULL,
    `void_reason` VARCHAR(255) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `payments_number_key`(`number`),
    INDEX `payments_invoice_id_idx`(`invoice_id`),
    INDEX `payments_paid_at_idx`(`paid_at`),
    INDEX `payments_branch_id_paid_at_idx`(`branch_id`, `paid_at`),
    INDEX `payments_patient_id_paid_at_idx`(`patient_id`, `paid_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `expenses` (
    `id` CHAR(36) NOT NULL,
    `branch_id` CHAR(36) NOT NULL,
    `category` ENUM('SUPPLIES', 'LABORATORY', 'RENT', 'SALARIES', 'UTILITIES', 'EQUIPMENT', 'MAINTENANCE', 'TAXES', 'MARKETING', 'OTHER') NOT NULL,
    `description` VARCHAR(200) NOT NULL,
    `supplier` VARCHAR(150) NULL,
    `amount` DECIMAL(12, 2) NOT NULL,
    `method` ENUM('CASH', 'CIB', 'EDAHABIA', 'CCP', 'BANK_TRANSFER', 'CHEQUE', 'OTHER') NOT NULL,
    `reference` VARCHAR(100) NULL,
    `expense_date` DATE NOT NULL,
    `created_by_id` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `deleted_at` DATETIME(3) NULL,
    `deleted_by_id` CHAR(36) NULL,
    `delete_reason` VARCHAR(255) NULL,

    INDEX `expenses_deleted_at_expense_date_idx`(`deleted_at`, `expense_date`),
    INDEX `expenses_branch_id_expense_date_idx`(`branch_id`, `expense_date`),
    INDEX `expenses_category_expense_date_idx`(`category`, `expense_date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `cash_closings` (
    `id` CHAR(36) NOT NULL,
    `branch_id` CHAR(36) NOT NULL,
    `date` DATE NOT NULL,
    `opening_cash` DECIMAL(12, 2) NOT NULL,
    `cash_in` DECIMAL(12, 2) NOT NULL,
    `cash_out` DECIMAL(12, 2) NOT NULL,
    `expected` DECIMAL(12, 2) NOT NULL,
    `counted` DECIMAL(12, 2) NOT NULL,
    `difference` DECIMAL(12, 2) NOT NULL,
    `note` VARCHAR(500) NULL,
    `closed_by_id` CHAR(36) NULL,
    `closed_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `cash_closings_date_idx`(`date`),
    UNIQUE INDEX `cash_closings_branch_id_date_key`(`branch_id`, `date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `invoices` ADD CONSTRAINT `invoices_patient_id_fkey` FOREIGN KEY (`patient_id`) REFERENCES `patients`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `invoices` ADD CONSTRAINT `invoices_branch_id_fkey` FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `invoices` ADD CONSTRAINT `invoices_practitioner_id_fkey` FOREIGN KEY (`practitioner_id`) REFERENCES `practitioners`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `invoices` ADD CONSTRAINT `invoices_appointment_id_fkey` FOREIGN KEY (`appointment_id`) REFERENCES `appointments`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `invoices` ADD CONSTRAINT `invoices_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `invoices` ADD CONSTRAINT `invoices_issued_by_id_fkey` FOREIGN KEY (`issued_by_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `invoices` ADD CONSTRAINT `invoices_cancelled_by_id_fkey` FOREIGN KEY (`cancelled_by_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `invoice_lines` ADD CONSTRAINT `invoice_lines_invoice_id_fkey` FOREIGN KEY (`invoice_id`) REFERENCES `invoices`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `invoice_lines` ADD CONSTRAINT `invoice_lines_treatment_id_fkey` FOREIGN KEY (`treatment_id`) REFERENCES `treatments`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payments` ADD CONSTRAINT `payments_invoice_id_fkey` FOREIGN KEY (`invoice_id`) REFERENCES `invoices`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payments` ADD CONSTRAINT `payments_patient_id_fkey` FOREIGN KEY (`patient_id`) REFERENCES `patients`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payments` ADD CONSTRAINT `payments_branch_id_fkey` FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payments` ADD CONSTRAINT `payments_received_by_id_fkey` FOREIGN KEY (`received_by_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payments` ADD CONSTRAINT `payments_voided_by_id_fkey` FOREIGN KEY (`voided_by_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `expenses` ADD CONSTRAINT `expenses_branch_id_fkey` FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `expenses` ADD CONSTRAINT `expenses_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `expenses` ADD CONSTRAINT `expenses_deleted_by_id_fkey` FOREIGN KEY (`deleted_by_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `cash_closings` ADD CONSTRAINT `cash_closings_branch_id_fkey` FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `cash_closings` ADD CONSTRAINT `cash_closings_closed_by_id_fkey` FOREIGN KEY (`closed_by_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;


-- Safety net for amounts (the API validates the same rules).
ALTER TABLE `treatments` ADD CONSTRAINT `treatments_price_check` CHECK (`price` >= 0);
ALTER TABLE `invoices` ADD CONSTRAINT `invoices_amounts_check` CHECK (`subtotal` >= 0 AND `discount` >= 0 AND `total` >= 0 AND `paid_amount` >= 0 AND `paid_amount` <= `total`);
ALTER TABLE `invoice_lines` ADD CONSTRAINT `invoice_lines_amounts_check` CHECK (`quantity` > 0 AND `unit_price` >= 0 AND `discount` >= 0 AND `total` >= 0);
ALTER TABLE `payments` ADD CONSTRAINT `payments_amount_check` CHECK (`amount` > 0);
ALTER TABLE `expenses` ADD CONSTRAINT `expenses_amount_check` CHECK (`amount` > 0);
