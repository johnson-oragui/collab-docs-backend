import { OrganisationMembershipEntity } from '@/organisation-memberships/organisation-memberships.entity';
import { DocumentEntity } from './document.entity';
import { TDocumentActionEnum } from '@/commons/enums';
import { TDocumentAccessLevelEnum } from '@/database/database.enums';
import { OrganisationEntity } from '@/organisations/organisations.entity';

export interface IDocumentAccessInput {
  document: DocumentEntity;
  actorMembership: OrganisationMembershipEntity;
  action: TDocumentActionEnum;
  hasOrgPermission: boolean;
  isOrgAdmin?: boolean;
  creatorMembershipActive?: boolean;
}

export interface IDocumentAccessDecision {
  allowed: boolean;
  reason?: string;
  accessLevel?: TDocumentAccessLevelEnum;
}
export interface ILifecycleActorContext {
  document: DocumentEntity;
  actorMembership: OrganisationMembershipEntity;
  hasOrgPermission: boolean;
  isOrgAdmin?: boolean;
  creatorMembershipActive?: boolean;
}

export interface IPublishDocumentInput extends ILifecycleActorContext {
  roleId?: string | null;
}

export interface IRestoreFromTrashInput extends ILifecycleActorContext {
  organisation: OrganisationEntity;
  now?: Date;
}

export interface IDocumentRequestContext {
  organisationId: string;
  actorMembership: OrganisationMembershipEntity;
  organisation?: OrganisationEntity;
  hasOrgPermission: (permissionKey: string) => boolean | Promise<boolean>;
  isOrgAdmin?: boolean;
  creatorMembershipActive?: boolean;
  findMembershipById?: (
    membershipId: string,
  ) => Promise<OrganisationMembershipEntity | null>;
}
export interface IPurgeExpiredTrashResult {
  skippedDueToLock: boolean;
  scannedCount: number;
  purgedCount: number;
  skippedCount: number;
}