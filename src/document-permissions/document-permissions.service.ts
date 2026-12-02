import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';

import {
  DocumentAccessLevelEnum,
  DocumentStatusEnum,
} from '@/database/database.enums';
import { OrganisationMembershipEntity } from '@/organisation-memberships/organisation-memberships.entity';
import { DocumentPermissionEntity } from './document-permission.entity';
import { DocumentEntity } from '@/document/document.entity';
import {
  IGrantorContext,
  IRevokeDocumentPermissionInput,
  IUpsertDocumentPermissionInput,
} from './document-permission.interface';
import { asyncStore } from '@/commons/storage/async-storage';

@Injectable()
export class DocumentPermissionService {
  constructor(
    @InjectRepository(DocumentPermissionEntity)
    private readonly permissionRepo: Repository<DocumentPermissionEntity>,
  ) {}

  async listActivePermissions(
    document: DocumentEntity,
    ctx: IGrantorContext,
  ): Promise<DocumentPermissionEntity[]> {
    this.assertDocumentNotDeleted(document);
    this.assertSameOrganisation(document, ctx.actorMembership, 'Actor');

    await this.assertCanManagePermissions(document, ctx);

    return this.permissionRepo.find({
      where: {
        documentId: document.id,
        isDeleted: false,
      },
      order: { createdAt: 'ASC' },
    });
  }

  async grantOrUpdatePermission(
    input: IUpsertDocumentPermissionInput,
    entityManager?: EntityManager,
  ): Promise<DocumentPermissionEntity> {
    const {
      document,
      actorMembership,
      targetMembership,
      accessLevel,
      hasOrgManagePermission,
      isOrgAdmin = false,
      creatorMembershipActive = true,
    } = input;
    const requestId = asyncStore.getStore()?.requestId;
    const permissionRepo =
      entityManager?.getRepository(DocumentPermissionEntity) ??
      this.permissionRepo;

    this.assertDocumentNotDeleted(document);
    this.assertSameOrganisation(document, actorMembership, 'Actor');
    this.assertSameOrganisation(document, targetMembership, 'Target');

    if (document.status === DocumentStatusEnum.PRIVATE) {
      throw new ForbiddenException(
        'Cannot grant document permissions while document is PRIVATE; publish it to ACTIVE first',
      );
    }

    if (document.status === DocumentStatusEnum.ARCHIVED) {
      throw new ForbiddenException(
        'Cannot modify permissions on an ARCHIVED document',
      );
    }

    await this.assertCanManagePermissions(document, {
      actorMembership,
      hasOrgManagePermission,
      isOrgAdmin,
      creatorMembershipActive,
    });

    this.assertRoleScopeCompatibility(document, targetMembership);

    const actorMembershipId = actorMembership.id;
    const targetMembershipId = targetMembership.id;

    // Look up existing row (active or soft-deleted) to honor unique (document_id, organisation_membership_id)
    const existing = await permissionRepo.findOne({
      where: {
        documentId: document.id,
        organisationMembershipId: targetMembershipId,
      },
      withDeleted: true,
    });

    if (existing) {
      existing.accessLevel = accessLevel;
      existing.grantedByMembershipId = actorMembershipId;
      existing.isDeleted = false;
      existing.deletedAt = null;
      return permissionRepo.save(existing);
    }

    const created = permissionRepo.create({
      documentId: document.id,
      organisationMembershipId: targetMembershipId,
      accessLevel,
      grantedByMembershipId: actorMembershipId,
      isDeleted: false,
      requestId,
    });

    return permissionRepo.save(created);
  }

  async revokePermission(
    input: IRevokeDocumentPermissionInput,
    entityManager?: EntityManager,
  ): Promise<{ revoked: boolean }> {
    const {
      document,
      targetMembershipId,
      actorMembership,
      hasOrgManagePermission,
      isOrgAdmin = false,
      creatorMembershipActive = true,
    } = input;
    const permissionRepo =
      entityManager?.getRepository(DocumentPermissionEntity) ??
      this.permissionRepo;
    const requestId = asyncStore.getStore()?.requestId;

    this.assertDocumentNotDeleted(document);
    this.assertSameOrganisation(document, actorMembership, 'Actor');

    if (document.status === DocumentStatusEnum.ARCHIVED) {
      throw new ForbiddenException(
        'Cannot revoke permissions on an ARCHIVED document',
      );
    }

    await this.assertCanManagePermissions(
      document,
      {
        actorMembership,
        hasOrgManagePermission,
        isOrgAdmin,
        creatorMembershipActive,
      },
      entityManager,
    );

    const existing = await permissionRepo.findOne({
      where: {
        documentId: document.id,
        organisationMembershipId: targetMembershipId,
        isDeleted: false,
      },
    });

    if (!existing) {
      throw new NotFoundException('Active document permission not found');
    }

    existing.isDeleted = true;
    existing.deletedAt = new Date();
    existing.requestId = requestId || null;
    await permissionRepo.save(existing);

    return { revoked: true };
  }

  private async assertCanManagePermissions(
    document: DocumentEntity,
    ctx: IGrantorContext,
    entityManager?: EntityManager,
  ): Promise<void> {
    const permissionRepo =
      entityManager?.getRepository(DocumentPermissionEntity) ??
      this.permissionRepo;
    const {
      actorMembership,
      hasOrgManagePermission,
      isOrgAdmin = false,
      creatorMembershipActive = true,
    } = ctx;

    if (!hasOrgManagePermission) {
      throw new ForbiddenException(
        'Missing required organisation permission to manage document permissions',
      );
    }

    const actorMembershipId = (actorMembership as unknown as { id: string }).id;

    // Role scope check if document defines a roleId
    if (document.roleId) {
      const actorRoleId =
        (
          actorMembership as unknown as {
            roleId?: string | null;
            role?: { id?: string };
          }
        ).roleId ?? actorMembership.role?.id;

      if (!actorRoleId || actorRoleId !== document.roleId) {
        throw new ForbiddenException(
          'Grantor membership role does not match document role scope',
        );
      }
    }

    const isCreator = document.creatorMembershipId === actorMembershipId;
    if (isCreator && creatorMembershipActive) {
      return;
    }

    if (isOrgAdmin) {
      return;
    }

    const actorGrant = await permissionRepo.findOne({
      where: {
        documentId: document.id,
        organisationMembershipId: actorMembershipId,
        isDeleted: false,
      },
    });
    // console.log('actorGrant: ', JSON.stringify(actorGrant));

    if (actorGrant?.accessLevel === DocumentAccessLevelEnum.MANAGER) {
      return;
    }

    throw new ForbiddenException(
      'Grantor lacks MANAGER access or creator/admin authority for this document',
    );
  }

  private assertRoleScopeCompatibility(
    document: DocumentEntity,
    targetMembership: OrganisationMembershipEntity,
  ): void {
    if (!document.roleId) {
      return;
    }

    const targetRoleId =
      (
        targetMembership as unknown as {
          roleId?: string | null;
          role?: { id?: string };
        }
      ).roleId ?? targetMembership.role?.id;

    if (!targetRoleId || targetRoleId !== document.roleId) {
      throw new BadRequestException(
        'Target membership role does not match the document role scope',
      );
    }
  }

  private assertDocumentNotDeleted(document: DocumentEntity): void {
    if (document.isDeleted) {
      throw new NotFoundException('Document is in trash');
    }
  }

  private assertSameOrganisation(
    document: DocumentEntity,
    membership: OrganisationMembershipEntity & {
      organisationId?: string;
      organisation?: { id?: string };
    },
    label: 'Actor' | 'Target',
  ): void {
    const membershipOrgId =
      membership.organisationId ?? membership.organisation?.id;

    if (!membershipOrgId || membershipOrgId !== document.organisationId) {
      throw new ForbiddenException(
        `${label} membership does not belong to document organisation`,
      );
    }
  }
}
