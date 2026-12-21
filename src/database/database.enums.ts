export const RoleScopeEnum = Object.freeze({
  APPLICATION: 'APPLICATION',
  ORGANISATION: 'ORGANISATION',
} as const);
export type TRoleScopeEnum = (typeof RoleScopeEnum)[keyof typeof RoleScopeEnum];

export const RoleEnum = Object.freeze({
  APP_SUPER_ADMIN: 'APP_SUPER_ADMIN',
  ORG_ADMIN: 'ORG_ADMIN',
  ORG_SUB_ADMIN: 'ORG_SUB_ADMIN',
  ORG_MEMBER: 'ORG_MEMBER',
} as const);

export type TRoleEnum = (typeof RoleEnum)[keyof typeof RoleEnum];

export const OrganisationMembershipStatusEnum = Object.freeze({
  ACTIVE: 'ACTIVE',
  PENDING: 'PENDING',
  SUSPENDED: 'SUSPENDED',
} as const);

export type TOrganisationMembershipStatusEnum =
  (typeof OrganisationMembershipStatusEnum)[keyof typeof OrganisationMembershipStatusEnum];
export const InvitationStatusEnum = Object.freeze({
  PENDING: 'PENDING',
  ACCEPTED: 'ACCEPTED',
  EXPIRED: 'EXPIRED',
  REVOKED: 'REVOKED',
} as const);
export type TInvitationStatusEnum =
  (typeof InvitationStatusEnum)[keyof typeof InvitationStatusEnum];

export const OrganisationApiKeyStatusEnum = Object.freeze({
  ACTIVE: 'ACTIVE',
  SUSPENDED: 'SUSPENDED',
  DEACTIVATED: 'DEACTIVATED',
} as const);

export type TOrganisationApiKeyStatusEnum =
  (typeof OrganisationApiKeyStatusEnum)[keyof typeof OrganisationApiKeyStatusEnum];

export const UserSessionTokenStatusEnum = Object.freeze({
  ACTIVE: 'ACTIVE',
  USED: 'USED',
  REVOKED: 'REVOKED',
} as const);
export type TUserSessionTokenStatusEnum =
  (typeof UserSessionTokenStatusEnum)[keyof typeof UserSessionTokenStatusEnum];
export const OrganisationStatusEnum = Object.freeze({
  ACTIVE: 'ACTIVE',
  SUSPENDED: 'SUSPENDED',
} as const);

export type TOrganisationStatusEnum =
  (typeof OrganisationStatusEnum)[keyof typeof OrganisationStatusEnum];

export const EmailOutboxStatusEnum = Object.freeze({
  PENDING: 'PENDING',
  QUEUED: 'QUEUED',
  SENT: 'SENT',
  FAILED: 'FAILED',
} as const);

export type TEmailOutboxStatusEnum =
  (typeof EmailOutboxStatusEnum)[keyof typeof EmailOutboxStatusEnum];

export const EmailEventTypeEnum = Object.freeze({
  PASSWORD_RESET: 'PASSWORD_RESET',
  EMAIL_VERIFICATION: 'EMAIL_VERIFICATION',
  ORGANISATION_INVITATION: 'ORGANISATION_INVITATION',
  INFO: 'INFO',
  MAGIC_LINK: 'MAGIC_LINK',
} as const);

export type TEmailEventTypeEnum =
  (typeof EmailEventTypeEnum)[keyof typeof EmailEventTypeEnum];

export const NotificationStatusEnum = {
  DRAFT: 'DRAFT',
  PUBLISHED: 'PUBLISHED',
  ARCHIVED: 'ARCHIVED',
} as const;
export type TNotificationStatusEnum =
  (typeof NotificationStatusEnum)[keyof typeof NotificationStatusEnum];

export const NotificationTypeEnum = {
  SYSTEM: 'SYSTEM',
  ANNOUNCEMENT: 'ANNOUNCEMENT',
  REMINDER: 'REMINDER',
  ALERT: 'ALERT',
} as const;
export type TNotificationTypeEnum =
  (typeof NotificationTypeEnum)[keyof typeof NotificationTypeEnum];

export const NotificationOutboxStatusEnum = {
  PENDING: 'PENDING',
  PROCESSING: 'PROCESSING',
  DISPATCHED: 'DISPATCHED',
  FAILED: 'FAILED',
} as const;
export type TNotificationOutboxStatusEnum =
  (typeof NotificationOutboxStatusEnum)[keyof typeof NotificationOutboxStatusEnum];

export const NotificationOutboxEventTypeEnum = {
  NOTIFICATION_PUBLISHED: 'NOTIFICATION_PUBLISHED',
} as const;
export type TNotificationOutboxEventTypeEnum =
  (typeof NotificationOutboxEventTypeEnum)[keyof typeof NotificationOutboxEventTypeEnum];

export const DocumentStatusEnum = {
  PRIVATE: 'PRIVATE',
  ACTIVE: 'ACTIVE',
  ARCHIVED: 'ARCHIVED',
} as const;
export type TDocumentStatusEnum =
  (typeof DocumentStatusEnum)[keyof typeof DocumentStatusEnum];

export const DocumentAccessLevelEnum = {
  VIEWER: 'VIEWER',
  COMMENTER: 'COMMENTER',
  EDITOR: 'EDITOR',
  MANAGER: 'MANAGER',
} as const;

export type TDocumentAccessLevelEnum =
  (typeof DocumentAccessLevelEnum)[keyof typeof DocumentAccessLevelEnum];
