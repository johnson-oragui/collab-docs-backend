import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';

import { DocumentStatusEnum } from '@/database/database.enums';
import { OrganisationMembershipEntity } from '@/organisation-memberships/organisation-memberships.entity';
import { DocumentEntity } from './document.entity';
import {
  ILifecycleActorContext,
  IPublishDocumentInput,
  IRestoreFromTrashInput,
} from './document.interface';
import { asyncStore } from '@/commons/storage/async-storage';

const DEFAULT_TRASH_RETENTION_DAYS = 10;
const MIN_TRASH_RETENTION_DAYS = 1;
const MAX_TRASH_RETENTION_DAYS = 30;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

@Injectable()
export class DocumentLifecycleService {
  constructor(
    @InjectRepository(DocumentEntity)
    private readonly documentRepo: Repository<DocumentEntity>,
  ) {}

  async publishDocument(
    input: IPublishDocumentInput,
    entityManager?: EntityManager,
  ): Promise<DocumentEntity> {
    const {
      document,
      actorMembership,
      hasOrgPermission,
      creatorMembershipActive = true,
      roleId,
    } = input;

    this.assertNotDeleted(document);
    this.assertSameOrganisation(document, actorMembership);

    if (!hasOrgPermission) {
      throw new ForbiddenException(
        'Missing required organisation permission to publish document',
      );
    }

    if (document.status !== DocumentStatusEnum.PRIVATE) {
      throw new BadRequestException(
        `Only PRIVATE documents can be published to ACTIVE; current status is ${document.status}`,
      );
    }

    const actorMembershipId = this.getMembershipId(actorMembership);
    if (document.creatorMembershipId !== actorMembershipId) {
      throw new ForbiddenException(
        'Only the document creator membership can publish a PRIVATE document',
      );
    }

    if (!creatorMembershipActive) {
      throw new ForbiddenException('Creator membership is no longer active');
    }

    document.previousStatus = document.status;
    document.status = DocumentStatusEnum.ACTIVE;
    if (roleId !== undefined) {
      document.roleId = roleId;
    }
    document.requestId = asyncStore.getStore()?.requestId ?? null;

    return (
      entityManager?.getRepository(DocumentEntity) ?? this.documentRepo
    ).save(document);
  }

  async archiveDocument(
    input: ILifecycleActorContext,
    entityManager?: EntityManager,
  ): Promise<DocumentEntity> {
    const {
      document,
      actorMembership,
      hasOrgPermission,
      isOrgAdmin = false,
      creatorMembershipActive = true,
    } = input;

    this.assertNotDeleted(document);
    this.assertSameOrganisation(document, actorMembership);

    if (!hasOrgPermission) {
      throw new ForbiddenException(
        'Missing required organisation permission to archive document',
      );
    }

    if (document.status === DocumentStatusEnum.ARCHIVED) {
      throw new BadRequestException('Document is already ARCHIVED');
    }

    this.assertCanMutateDocumentState(
      document,
      actorMembership,
      isOrgAdmin,
      creatorMembershipActive,
    );

    document.previousStatus = document.status;
    document.status = DocumentStatusEnum.ARCHIVED;
    document.requestId = asyncStore.getStore()?.requestId ?? null;

    return (
      entityManager?.getRepository(DocumentEntity) ?? this.documentRepo
    ).save(document);
  }

  async restoreFromArchive(
    input: ILifecycleActorContext,
    entityManager?: EntityManager,
  ): Promise<DocumentEntity> {
    const {
      document,
      actorMembership,
      hasOrgPermission,
      isOrgAdmin = false,
      creatorMembershipActive = true,
    } = input;

    this.assertNotDeleted(document);
    this.assertSameOrganisation(document, actorMembership);

    if (!hasOrgPermission) {
      throw new ForbiddenException(
        'Missing required organisation permission to restore archived document',
      );
    }

    if (document.status !== DocumentStatusEnum.ARCHIVED) {
      throw new BadRequestException(
        'Only ARCHIVED documents can be restored from archive',
      );
    }

    this.assertCanMutateDocumentState(
      document,
      actorMembership,
      isOrgAdmin,
      creatorMembershipActive,
    );

    const restoredStatus =
      document.previousStatus &&
      document.previousStatus !== DocumentStatusEnum.ARCHIVED
        ? document.previousStatus
        : DocumentStatusEnum.ACTIVE;

    document.status = restoredStatus;
    document.previousStatus = null;
    document.requestId = asyncStore.getStore()?.requestId ?? null;

    return (
      entityManager?.getRepository(DocumentEntity) ?? this.documentRepo
    ).save(document);
  }

  async moveToTrash(
    input: ILifecycleActorContext & { now?: Date },
    entityManager?: EntityManager,
  ): Promise<DocumentEntity> {
    const {
      document,
      actorMembership,
      hasOrgPermission,
      isOrgAdmin = false,
      creatorMembershipActive = true,
      now = new Date(),
    } = input;

    this.assertSameOrganisation(document, actorMembership);

    if (!hasOrgPermission) {
      throw new ForbiddenException(
        'Missing required organisation permission to delete document',
      );
    }

    if (document.isDeleted) {
      throw new BadRequestException('Document is already in trash');
    }

    this.assertCanMutateDocumentState(
      document,
      actorMembership,
      isOrgAdmin,
      creatorMembershipActive,
    );

    document.isDeleted = true;
    document.deletedAt = now;

    return (
      entityManager?.getRepository(DocumentEntity) ?? this.documentRepo
    ).save(document);
  }

  async restoreFromTrash(
    input: IRestoreFromTrashInput,
    entityManager?: EntityManager,
  ): Promise<DocumentEntity> {
    const {
      document,
      actorMembership,
      organisation,
      hasOrgPermission,
      isOrgAdmin = false,
      creatorMembershipActive = true,
      now = new Date(),
    } = input;

    this.assertSameOrganisation(document, actorMembership);

    if (organisation.id !== document.organisationId) {
      throw new ForbiddenException(
        'Organisation does not match document organisation',
      );
    }

    if (!hasOrgPermission) {
      throw new ForbiddenException(
        'Missing required organisation permission to restore document from trash',
      );
    }

    if (!document.isDeleted) {
      throw new BadRequestException('Document is not in trash');
    }

    this.assertCanMutateDocumentState(
      document,
      actorMembership,
      isOrgAdmin,
      creatorMembershipActive,
    );

    if (!document.deletedAt) {
      throw new BadRequestException(
        'Trashed document is missing deletedAt timestamp',
      );
    }

    const retentionDays = this.normalizeRetentionDays(
      (organisation as unknown as { documentTrashRetentionDays?: number })
        .documentTrashRetentionDays,
    );
    const purgeDeadlineMs =
      new Date(document.deletedAt).getTime() + retentionDays * MS_PER_DAY;

    if (now.getTime() >= purgeDeadlineMs) {
      throw new ForbiddenException(
        'Document retention period has expired and can no longer be restored',
      );
    }

    document.isDeleted = false;
    document.deletedAt = null;

    return (
      entityManager?.getRepository(DocumentEntity) ?? this.documentRepo
    ).save(document);
  }

  private assertCanMutateDocumentState(
    document: DocumentEntity,
    actorMembership: OrganisationMembershipEntity,
    isOrgAdmin: boolean,
    creatorMembershipActive: boolean,
  ): void {
    const actorMembershipId = this.getMembershipId(actorMembership);
    const isCreator = document.creatorMembershipId === actorMembershipId;

    if (document.status === DocumentStatusEnum.PRIVATE) {
      if (creatorMembershipActive && isCreator) {
        return;
      }
      if (!creatorMembershipActive && isOrgAdmin) {
        return;
      }
      throw new ForbiddenException(
        'Insufficient authority for PRIVATE document lifecycle transition',
      );
    }

    if (isCreator || isOrgAdmin) {
      return;
    }

    throw new ForbiddenException(
      'Only document creator or authorised organisation administrator can perform this lifecycle transition',
    );
  }

  private normalizeRetentionDays(rawDays: number | undefined): number {
    if (typeof rawDays !== 'number' || Number.isNaN(rawDays)) {
      return DEFAULT_TRASH_RETENTION_DAYS;
    }
    return Math.min(
      MAX_TRASH_RETENTION_DAYS,
      Math.max(MIN_TRASH_RETENTION_DAYS, Math.floor(rawDays)),
    );
  }

  private assertNotDeleted(document: DocumentEntity): void {
    if (document.isDeleted) {
      throw new NotFoundException('Document is in trash');
    }
  }

  private assertSameOrganisation(
    document: DocumentEntity,
    membership: OrganisationMembershipEntity,
  ): void {
    const membershipOrgId =
      (
        membership as unknown as {
          organisationId?: string;
          organisation?: { id?: string };
        }
      ).organisationId ?? membership.organisation?.id;

    if (!membershipOrgId || membershipOrgId !== document.organisationId) {
      throw new ForbiddenException(
        'Membership does not belong to document organisation',
      );
    }
  }

  private getMembershipId(membership: OrganisationMembershipEntity): string {
    return (membership as unknown as { id: string }).id;
  }
}
