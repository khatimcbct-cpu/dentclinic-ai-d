-- Single-row guarantee for the clinic profile (not expressible in the Prisma schema).
ALTER TABLE `clinic_settings` ADD CONSTRAINT `clinic_settings_singleton` CHECK (`id` = 1);
