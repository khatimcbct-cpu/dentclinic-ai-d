/**
 * Stable error codes returned by the API in `{ code }`. They double as translation
 * keys in the front-end (`errors.*`), so messages are never hardcoded in the API.
 */
export const ERROR_CODES = {
  validation: 'errors.validation',
  unauthenticated: 'errors.unauthenticated',
  forbidden: 'errors.forbidden',
  notFound: 'errors.notFound',
  conflict: 'errors.conflict',
  rateLimited: 'errors.rateLimited',
  csrf: 'errors.csrf',
  passwordChangeRequired: 'errors.passwordChangeRequired',
  invalidCredentials: 'errors.invalidCredentials',
  accountLocked: 'errors.accountLocked',
  accountInactive: 'errors.accountInactive',
  setupCompleted: 'errors.setupCompleted',
  invalidSetupToken: 'errors.invalidSetupToken',
  emailTaken: 'errors.emailTaken',
  branchCodeTaken: 'errors.branchCodeTaken',
  roleNameTaken: 'errors.roleNameTaken',
  systemRoleLocked: 'errors.systemRoleLocked',
  roleInUse: 'errors.roleInUse',
  cannotModifySelf: 'errors.cannotModifySelf',
  lastSuperAdmin: 'errors.lastSuperAdmin',
  superAdminOnly: 'errors.superAdminOnly',
  currentPasswordWrong: 'errors.currentPasswordWrong',
  mainBranchLocked: 'errors.mainBranchLocked',
  patientArchived: 'errors.patientArchived',
  practitionerUnavailable: 'errors.practitionerUnavailable',
  practitionerUserTaken: 'errors.practitionerUserTaken',
  practitionerHasAppointments: 'errors.practitionerHasAppointments',
  roomNameTaken: 'errors.roomNameTaken',
  roomBranchMismatch: 'errors.roomBranchMismatch',
  typeNameTaken: 'errors.typeNameTaken',
  appointmentConflict: 'errors.appointmentConflict',
  invalidStatusTransition: 'errors.invalidStatusTransition',
  appointmentLocked: 'errors.appointmentLocked',
  encryptionKeyMissing: 'errors.encryptionKeyMissing',
  whatsappNotConfigured: 'errors.whatsappNotConfigured',
  whatsappDisabled: 'errors.whatsappDisabled',
  whatsappNoConsent: 'errors.whatsappNoConsent',
  whatsappNoPhone: 'errors.whatsappNoPhone',
  whatsappWindowClosed: 'errors.whatsappWindowClosed',
  whatsappProviderError: 'errors.whatsappProviderError',
  templateNotFound: 'errors.templateNotFound',
  templateTaken: 'errors.templateTaken',
  templateVariableUnknown: 'errors.templateVariableUnknown',
  templateVariableCount: 'errors.templateVariableCount',
  templateNameFormat: 'errors.templateNameFormat',
  aiNotConfigured: 'errors.aiNotConfigured',
  aiDisabled: 'errors.aiDisabled',
  aiAcknowledgementRequired: 'errors.aiAcknowledgementRequired',
  aiProviderError: 'errors.aiProviderError',
  aiLimitReached: 'errors.aiLimitReached',
  aiConversationClosed: 'errors.aiConversationClosed',
  audioInvalid: 'errors.audioInvalid',
  internal: 'errors.internal',
} as const;
export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];

export interface ApiErrorBody {
  statusCode: number;
  code: ErrorCode | string;
  message: string;
  issues?: { path: string; message: string }[];
}
