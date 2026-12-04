import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';

import {
  DocumentAccessLevelEnum,
  DocumentStatusEnum,
  TDocumentAccessLevelEnum,
  type TDocumentStatusEnum,
} from '@/database/database.enums';
import { DocumentPermissionEntity } from '@/document-permissions/document-permission.entity';
import {
  IDocumentAccessDecision,
  IDocumentAccessInput,
} from './document.interface';
import { DocumentActionEnum, TDocumentActionEnum } from '@/commons/enums';

const ACCESS_LEVEL_RANK: Record<TDocumentAccessLevelEnum, number> = {
  [DocumentAccessLevelEnum.VIEWER]: 1,
  [DocumentAccessLevelEnum.COMMENTER]: 2,
  [DocumentAccessLevelEnum.EDITOR]: 3,
  [DocumentAccessLevelEnum.MANAGER]: 4,
};

@Injectable()
export class DocumentAccessService {
  constructor(
    @InjectRepository(DocumentPermissionEntity)
    private readonly permissionRepo: Repository<DocumentPermissionEntity>,
  ) {}

  async evaluateAccess(
    input: IDocumentAccessInput,
    entityManager?: EntityManager,
  ): Promise<IDocumentAccessDecision> {
    const permissionRepo =
      entityManager?.getRepository(DocumentPermissionEntity) ??
      this.permissionRepo;
    const {
      document,
      actorMembership,
      action,
      hasOrgPermission,
      isOrgAdmin = false,
      creatorMembershipActive = true,
    } = input;

    const actorMembershipId = actorMembership.id;
    const actorOrgId =
      (
        actorMembership as unknown as {
          organisationId?: string;
          organisation?: { id: string };
        }
      ).organisationId ?? actorMembership.organisation?.id;

    if (!actorOrgId || actorOrgId !== document.organisationId) {
      return {
        allowed: false,
        reason: 'Membership does not belong to document organisation',
      };
    }

    if (!hasOrgPermission) {
      return {
        allowed: false,
        reason: 'Missing required organisation permission',
      };
    }

    // soft-deleted documents are blocked from normal operations (restore is handled by lifecycle flow)
    if (document.isDeleted && action !== DocumentActionEnum.RESTORE) {
      return { allowed: false, reason: 'Document is in trash' };
    }

    // PRIVATE document handling
    if (document.status === DocumentStatusEnum.PRIVATE) {
      const isCreator = document.creatorMembershipId === actorMembershipId;

      if (creatorMembershipActive) {
        if (!isCreator) {
          return {
            allowed: false,
            reason: 'Private document is restricted to creator membership',
          };
        }
      } else {
        // Creator membership removed/inactive: only authorised org admins may access
        if (!isCreator && !isOrgAdmin) {
          return {
            allowed: false,
            reason:
              'Private document with inactive creator is restricted to authorised organisation administrators',
          };
        }
        if (isCreator && !creatorMembershipActive) {
          return {
            allowed: false,
            reason: 'Creator membership is no longer active',
          };
        }
      }

      this.assertStatusAllowsAction(document.status, action);
      return { allowed: true };
    }

    // Role scope evaluation: if document.roleId is set, membership role must match
    if (document.roleId) {
      const actorRoleId =
        (
          actorMembership as unknown as {
            roleId?: string | null;
            role?: { id?: string };
          }
        ).roleId ?? actorMembership.role?.id;

      if (!actorRoleId || actorRoleId !== document.roleId) {
        return {
          allowed: false,
          reason: 'Membership role does not match document role scope',
        };
      }
    }

    // Document-specific permission grant check (does not override role scope)
    const isCreator = document.creatorMembershipId === actorMembershipId;
    const permission = await permissionRepo.findOne({
      where: {
        documentId: document.id,
        organisationMembershipId: actorMembershipId,
        isDeleted: false,
      },
    });

    if (!isCreator && !isOrgAdmin) {
      if (!permission) {
        return {
          allowed: false,
          reason: 'No active document permission grant for membership',
        };
      }

      if (!this.permissionSatisfiesAction(permission.accessLevel, action)) {
        return {
          allowed: false,
          reason: `Access level ${permission.accessLevel} is insufficient for ${action}`,
        };
      }
    }

    this.assertStatusAllowsAction(document.status, action);

    return {
      allowed: true,
      accessLevel: permission?.accessLevel,
    };
  }

  async assertAccess(
    input: IDocumentAccessInput,
    entityManager?: EntityManager,
  ): Promise<void> {
    if (
      input.document.isDeleted &&
      input.action !== DocumentActionEnum.RESTORE
    ) {
      throw new NotFoundException('Document not found');
    }

    const decision = await this.evaluateAccess(input, entityManager);
    if (!decision.allowed) {
      throw new ForbiddenException(decision.reason ?? 'Access denied');
    }
  }

  private permissionSatisfiesAction(
    accessLevel: TDocumentAccessLevelEnum,
    action: TDocumentActionEnum,
  ): boolean {
    const rank = ACCESS_LEVEL_RANK[accessLevel] ?? 0;

    switch (action) {
      case DocumentActionEnum.READ:
        return rank >= ACCESS_LEVEL_RANK[DocumentAccessLevelEnum.VIEWER];
      case DocumentActionEnum.COMMENT:
        return rank >= ACCESS_LEVEL_RANK[DocumentAccessLevelEnum.COMMENTER];
      case DocumentActionEnum.EDIT:
        return rank >= ACCESS_LEVEL_RANK[DocumentAccessLevelEnum.EDITOR];
      case DocumentActionEnum.MANAGE_PERMISSIONS:
        return rank >= ACCESS_LEVEL_RANK[DocumentAccessLevelEnum.MANAGER];
      case DocumentActionEnum.ARCHIVE:
      case DocumentActionEnum.RESTORE:
      case DocumentActionEnum.DELETE:
        // Lifecycle/destructive operations require organisation-level permissions
        return true;
      default:
        return false;
    }
  }

  private assertStatusAllowsAction(
    status: TDocumentStatusEnum,
    action: TDocumentActionEnum,
  ): void {
    if (status === DocumentStatusEnum.ARCHIVED) {
      if (action === DocumentActionEnum.EDIT) {
        throw new ForbiddenException('Archived documents cannot be edited');
      }
    }
  }
}
