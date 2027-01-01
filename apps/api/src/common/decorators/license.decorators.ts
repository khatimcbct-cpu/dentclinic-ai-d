import { applyDecorators, SetMetadata } from '@nestjs/common';
import type { LicenseFeature } from '@dentclinic/shared';

export const ALLOW_READ_ONLY = 'dc:allowReadOnly';
export const ALLOW_DURING_MAINTENANCE = 'dc:allowDuringMaintenance';
export const REQUIRED_FEATURE = 'dc:requiredFeature';

/** State-changing route that stays available in licence read-only mode (login, licence, backups). */
export const AllowReadOnly = () => SetMetadata(ALLOW_READ_ONLY, true);

/** State-changing route that stays available while an update or a restore is running. */
export const AllowDuringMaintenance = () => SetMetadata(ALLOW_DURING_MAINTENANCE, true);

export const LicenseExempt = () => applyDecorators(AllowReadOnly(), AllowDuringMaintenance());

/** State-changing routes of a paid option (WhatsApp, AI, telephony, campaigns). Reading stays possible. */
export const RequiresFeature = (feature: LicenseFeature) => SetMetadata(REQUIRED_FEATURE, feature);
