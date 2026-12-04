export const PermissionAssignmentModeEnum = Object.freeze({
  DEFAULT: 'DEFAULT',
  CUSTOM: 'CUSTOM',
  NONE: 'NONE',
} as const);

export type TPermissionAssignmentModeEnum =
  (typeof PermissionAssignmentModeEnum)[keyof typeof PermissionAssignmentModeEnum];

export const OrganisationRoleEnum = Object.freeze({
  ORG_ADMIN: 'ORG_ADMIN',
  ORG_SUB_ADMIN: 'ORG_SUB_ADMIN',
  ORG_MEMBER: 'ORG_MEMBER',
} as const);

export type TOrganisationRoleEnum =
  (typeof OrganisationRoleEnum)[keyof typeof OrganisationRoleEnum];

export const OrganisationAuditEventEnum = Object.freeze({
  INVITATION_CREATED: 'INVITATION_CREATED',
  INVITATION_ACCEPTED: 'INVITATION_ACCEPTED',
  INVITATION_REVOKED: 'INVITATION_REVOKED',
  INVITATION_EXPIRED: 'INVITATION_EXPIRED',
  INVITATION_RESENT: 'INVITATION_RESENT',
  MEMBER_SUSPENDED: 'MEMBER_SUSPENDED',
  MEMBER_UNSUSPENDED: 'MEMBER_UNSUSPENDED',
  MEMBERSHIP_PERMISSIONS_UPDATED: 'MEMBERSHIP_PERMISSIONS_UPDATED',
  MEMBERSHIP_ROLE_REASSIGN: 'MEMBERSHIP_ROLE_REASSIGN',
  MEMBER_REMOVAL: 'MEMBER_REMOVAL',
  OWNERSHIP_TRANSFERRED: 'OWNERSHIP_TRANSFERRED',
  DOCUMENT_CREATED: 'DOCUMENT_CREATED',
  DOCUMENT_EDITED: 'DOCUMENT_EDITED',
  DOCUMENT_ARCHIVED: 'DOCUMENT_ARCHIVED',
  DOCUMENT_TRASHED: 'DOCUMENT_TRASHED',
  DOCUMENT_ARCHIVE_RESTORED: 'DOCUMENT_ARCHIVE_RESTORED',
  DOCUMENT_TRASH_RESTORED: 'DOCUMENT_TRASH_RESTORED',
  DOCUMENT_PUBLISHED: 'DOCUMENT_PUBLISHED',
  DOCUMENT_PERMISSION_GRANTED: 'DOCUMENT_PERMISSION_GRANTED',
  DOCUMENT_PERMISSION_REVOKED: 'DOCUMENT_PERMISSION_REVOKED',
  DOCUMENT_COMMENT_CREATED: 'DOCUMENT_COMMENT_CREATED',
  DOCUMENT_COMMENT_UPDATED: 'DOCUMENT_COMMENT_UPDATED',
  DOCUMENT_COMMENT_DELETED: 'DOCUMENT_COMMENT_DELETED',
} as const);

export type TOrganisationAuditEventEnum =
  (typeof OrganisationAuditEventEnum)[keyof typeof OrganisationAuditEventEnum][keyof (typeof OrganisationAuditEventEnum)[keyof typeof OrganisationAuditEventEnum]];
export const ActionEnum = Object.freeze({
  SUSPENDED: 'SUSPENDED',
  UNSUSPENDED: 'UNSUSPENDED',
} as const);

export type TActionEnum = (typeof ActionEnum)[keyof typeof ActionEnum];
export const CreatableNotificationStatusEnum = {
  DRAFT: 'DRAFT',
  PUBLISHED: 'PUBLISHED',
} as const;

export type TCreatableNotificationStatusEnum =
  (typeof CreatableNotificationStatusEnum)[keyof typeof CreatableNotificationStatusEnum];

export const DocumentActionEnum = {
  READ: 'READ',
  COMMENT: 'COMMENT',
  EDIT: 'EDIT',
  MANAGE_PERMISSIONS: 'MANAGE_PERMISSIONS',
  ARCHIVE: 'ARCHIVE',
  RESTORE: 'RESTORE',
  DELETE: 'DELETE',
} as const;

export type TDocumentActionEnum =
  (typeof DocumentActionEnum)[keyof typeof DocumentActionEnum];
