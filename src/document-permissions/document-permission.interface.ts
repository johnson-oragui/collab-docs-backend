import { TDocumentAccessLevelEnum } from '@/database/database.enums';
import { DocumentEntity } from '@/document/document.entity';
import { OrganisationMembershipEntity } from '@/organisation-memberships/organisation-memberships.entity';

export interface IGrantorContext {
  actorMembership: OrganisationMembershipEntity;
  hasOrgManagePermission: boolean;
  isOrgAdmin?: boolean;
  creatorMembershipActive?: boolean;
}

export interface IUpsertDocumentPermissionInput extends IGrantorContext {
  document: DocumentEntity;
  targetMembership: OrganisationMembershipEntity;
  accessLevel: TDocumentAccessLevelEnum;
}

export interface IRevokeDocumentPermissionInput extends IGrantorContext {
  document: DocumentEntity;
  targetMembershipId: string;
}
