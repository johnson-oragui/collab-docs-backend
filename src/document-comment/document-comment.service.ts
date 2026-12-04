import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  EntityManager,
  FindOptionsWhere,
  Repository,
} from 'typeorm';

import { ApiResponseDto } from '@/commons/dtos/api-response.dto';
import {
  IPaginationMetaDto,
  PaginationMetaDto,
} from '@/commons/dtos/pagination-meta.dto';
import { OrganisationMembershipEntity } from '@/organisation-memberships/organisation-memberships.entity';
import { DocumentCommentEntity } from './document-comment.entity';
import { DocumentEntity } from '@/document/document.entity';
import { DocumentPermissionEntity } from '@/document-permissions/document-permission.entity';
import { DocumentAccessService } from '@/document/document-access.service';
import {
  DocumentAccessLevelEnum,
  DocumentStatusEnum,
  OrganisationMembershipStatusEnum,
  RoleEnum,
} from '@/database/database.enums';
import { Request as ExRequest } from 'express';
import {
  CreateDocumentCommentDto,
  DocumentCommentResponseDto,
} from './dto/document-comment.create.dto';
import { asyncStore } from '@/commons/storage/async-storage';
import { handleServiceMethodError } from '@/commons/util/errorHandler';
import { QueryDto } from '@/commons/dtos/query.dto';
import {
  DocumentActionEnum,
  OrganisationAuditEventEnum,
} from '@/commons/enums';
import { UpdateDocumentCommentDto } from './dto/document-comment.update.dto';
import { OrganisationAuditEntity } from '@/organisation_audit/organisation_audit.entity';

@Injectable()
export class DocumentCommentService {
  constructor(
    @InjectRepository(DocumentCommentEntity)
    private readonly commentRepo: Repository<DocumentCommentEntity>,
    @InjectRepository(DocumentEntity)
    private readonly documentRepo: Repository<DocumentEntity>,
    @InjectRepository(DocumentPermissionEntity)
    private readonly permissionRepo: Repository<DocumentPermissionEntity>,
    @InjectRepository(OrganisationMembershipEntity)
    private readonly membershipRepo: Repository<OrganisationMembershipEntity>,
    private readonly accessService: DocumentAccessService,

    @InjectDataSource() private readonly dataSource: DataSource,
  ) {}

  private getCommentContext(request: ExRequest) {
    return {
      organisationId:
        request.decodedUser?.organisationId ?? request.organisation?.id,
      actorMembership: request.membership,
      isOrgAdmin: request.membership?.role?.name === RoleEnum.ORG_ADMIN,
      creatorMembershipActive: async (
        docId: string,
        entityManager?: EntityManager,
      ) => {
        const membership = await (
          entityManager?.getRepository(OrganisationMembershipEntity) ??
          this.membershipRepo
        ).findOne({
          where: { createdDocuments: { id: docId } },
        });
        return membership?.status === OrganisationMembershipStatusEnum.ACTIVE;
      },
    };
  }

  async createComment(
    request: ExRequest,
    documentId: string,
    dto: CreateDocumentCommentDto,
  ): Promise<ApiResponseDto<DocumentCommentResponseDto>> {
    const requestId = asyncStore.getStore()?.requestId;
    try {
      const saved = await this.dataSource.transaction(async (entityManager) => {
        const commentRepo = entityManager.getRepository(DocumentCommentEntity);
        const auditRepo = entityManager.getRepository(OrganisationAuditEntity);

        const ctx = this.getCommentContext(request);
        const document = await this.loadActiveDocumentOrThrow(
          documentId,
          ctx.organisationId,
        );

        await this.assertCanCommentOnDocument(ctx, document, entityManager);

        const entity = commentRepo.create({
          documentId: document.id,
          authorMembershipId: ctx.actorMembership.id,
          content: dto.content.trim(),
          editedAt: null,
          isDeleted: false,
          deletedAt: null,
          deletedByMembershipId: null,
          requestId: asyncStore.getStore()?.requestId ?? null,
        });

        const saved = await commentRepo.save(entity);
        await auditRepo.save(
          auditRepo.create({
            actor: request.user ?? null,
            eventType: OrganisationAuditEventEnum.DOCUMENT_COMMENT_CREATED,
            organisation: { id: ctx.organisationId },
            metadata: {
              action: 'DOCUMENT COMMENT CREATED',
              requestId,
              documentId: document.id,
            },
          }),
        );
        return saved;
      });

      return new ApiResponseDto({
        success: true,
        message: 'Comment created successfully.',
        data: this.toResponse(saved),
      });
    } catch (error) {
      return handleServiceMethodError(error, 'Failed to create comment');
    }
  }

  async listComments(
    request: ExRequest,
    documentId: string,
    query: QueryDto,
  ): Promise<ApiResponseDto<DocumentCommentResponseDto[], IPaginationMetaDto>> {
    try {
      const ctx = this.getCommentContext(request);
      const document = await this.loadActiveDocumentOrThrow(
        documentId,
        ctx.organisationId,
      );

      const creatorActive =
        document.status === DocumentStatusEnum.PRIVATE
          ? await ctx.creatorMembershipActive(document.id)
          : true;

      await this.accessService.assertAccess({
        document,
        actorMembership: {
          ...ctx.actorMembership,
          organisationId: ctx.organisationId,
        },
        action: DocumentActionEnum.READ,
        hasOrgPermission: true,
        isOrgAdmin: ctx.isOrgAdmin,
        creatorMembershipActive: creatorActive,
      });

      const page = query.page ?? 1;
      const limit = query.limit ?? 20;

      const where: FindOptionsWhere<DocumentCommentEntity> = {
        document: { id: document.id, organisationId: document.organisationId },
        isDeleted: false,
      };

      const [rows, total] = await this.commentRepo.findAndCount({
        where,
        relations: { authorMembership: { user: true } },
        order: { createdAt: 'ASC', id: 'ASC' },
        skip: (page - 1) * limit,
        take: limit,
      });

      const totalPages = Math.max(1, Math.ceil(total / limit));
      const meta = new PaginationMetaDto({
        page,
        total,
        limit,
        totalPages,
        hasNextPage: page < totalPages,
        hasPreviousPage: page > 1,
      });

      return new ApiResponseDto<
        DocumentCommentResponseDto[],
        IPaginationMetaDto
      >({
        success: true,
        message: 'Comments retrieved successfully.',
        data: rows.map((row) => this.toResponse(row)),
        meta,
      });
    } catch (error) {
      return handleServiceMethodError(error, 'Failed to list comments');
    }
  }

  async updateComment(
    request: ExRequest,
    documentId: string,
    commentId: string,
    dto: UpdateDocumentCommentDto,
  ): Promise<ApiResponseDto<DocumentCommentResponseDto>> {
    const requestId = asyncStore.getStore()?.requestId;
    try {
      const saved = await this.dataSource.transaction(async (entityManager) => {
        const commentRepo = entityManager.getRepository(DocumentCommentEntity);
        const auditRepo = entityManager.getRepository(OrganisationAuditEntity);

        const ctx = this.getCommentContext(request);
        const document = await this.loadActiveDocumentOrThrow(
          documentId,
          ctx.organisationId,
          entityManager,
        );
        const comment = await this.loadActiveCommentOrThrow(
          commentId,
          document.id,
          document.organisationId,
          entityManager,
        );

        await this.assertCanCommentOnDocument(ctx, document, entityManager);

        const isAuthor = comment.authorMembershipId === ctx.actorMembership.id;
        const isModerator = await this.isDocumentModerator(
          ctx,
          document,
          entityManager,
        );

        if (!isAuthor && !isModerator) {
          throw new ForbiddenException(
            'Only the comment author or a document moderator can edit this comment',
          );
        }

        comment.content = dto.content.trim();
        comment.editedAt = new Date();
        comment.requestId = asyncStore.getStore()?.requestId ?? null;

        const saved = await commentRepo.save(comment);
        await auditRepo.save(
          auditRepo.create({
            actor: request.user ?? null,
            eventType: OrganisationAuditEventEnum.DOCUMENT_COMMENT_UPDATED,
            organisation: { id: ctx.organisationId },
            metadata: {
              action: 'DOCUMENT COMMENT UPDATED',
              requestId,
              documentId: document.id,
            },
          }),
        );
        return saved;
      });

      return new ApiResponseDto({
        success: true,
        message: 'Comment updated successfully.',
        data: this.toResponse(saved),
      });
    } catch (error) {
      return handleServiceMethodError(error, 'Failed to update comment');
    }
  }

  async deleteComment(
    request: ExRequest,
    documentId: string,
    commentId: string,
  ): Promise<ApiResponseDto<{ deleted: boolean }>> {
    const requestId = asyncStore.getStore()?.requestId;
    try {
      const saved = await this.dataSource.transaction(async (entityManager) => {
        const commentRepo = entityManager.getRepository(DocumentCommentEntity);
        const auditRepo = entityManager.getRepository(OrganisationAuditEntity);

        const ctx = this.getCommentContext(request);
        const document = await this.loadActiveDocumentOrThrow(
          documentId,
          ctx.organisationId,
          entityManager,
        );
        const comment = await this.loadActiveCommentOrThrow(
          commentId,
          document.id,
          document.organisationId,
          entityManager,
        );

        const creatorActive =
          document.status === DocumentStatusEnum.PRIVATE
            ? await ctx.creatorMembershipActive(document.id, entityManager)
            : true;

        await this.accessService.assertAccess(
          {
            document,
            actorMembership: {
              ...ctx.actorMembership,
              organisationId: ctx.organisationId,
            },
            action: DocumentActionEnum.READ,
            hasOrgPermission: true,
            isOrgAdmin: ctx.isOrgAdmin,
            creatorMembershipActive: creatorActive,
          },
          entityManager,
        );

        const isAuthor = comment.authorMembershipId === ctx.actorMembership.id;
        const isModerator = await this.isDocumentModerator(
          ctx,
          document,
          entityManager,
        );

        if (!isAuthor && !isModerator) {
          throw new ForbiddenException(
            'Only the comment author or a document moderator can delete this comment',
          );
        }

        comment.isDeleted = true;
        comment.deletedAt = new Date();
        comment.deletedByMembershipId = ctx.actorMembership.id;
        comment.requestId = requestId ?? null;

        await this.commentRepo.save(comment);
        await auditRepo.save(
          auditRepo.create({
            actor: request.user ?? null,
            eventType: OrganisationAuditEventEnum.DOCUMENT_COMMENT_DELETED,
            organisation: { id: ctx.organisationId },
            metadata: {
              action: 'DOCUMENT COMMENT DELETED',
              requestId,
              documentId: document.id,
            },
          }),
        );
      });

      return new ApiResponseDto({
        success: true,
        message: 'Comment deleted successfully.',
        data: { deleted: true },
      });
    } catch (error) {
      return handleServiceMethodError(error, 'Failed to delete comment');
    }
  }

  private async assertCanCommentOnDocument(
    ctx: ReturnType<DocumentCommentService['getCommentContext']>,
    document: DocumentEntity,
    entityManager?: EntityManager,
  ): Promise<void> {
    if (!ctx.actorMembership || !ctx.organisationId) {
      throw new ForbiddenException(
        'Active organisation membership is required',
      );
    }

    const creatorActive =
      document.status === DocumentStatusEnum.PRIVATE
        ? await ctx.creatorMembershipActive(document.id, entityManager)
        : true;

    await this.accessService.assertAccess(
      {
        document,
        actorMembership: {
          ...ctx.actorMembership,
          organisationId: ctx.organisationId,
        },
        action: DocumentActionEnum.COMMENT,
        hasOrgPermission: true,
        isOrgAdmin: ctx.isOrgAdmin,
        creatorMembershipActive: creatorActive,
      },
      entityManager,
    );

    const isCreator = document.creatorMembershipId === ctx.actorMembership.id;
    if (isCreator || ctx.isOrgAdmin) {
      return;
    }

    const grant = await (
      entityManager?.getRepository(DocumentPermissionEntity) ??
      this.permissionRepo
    ).findOne({
      where: {
        documentId: document.id,
        organisationMembershipId: ctx.actorMembership.id,
        isDeleted: false,
      },
    });

    if (grant?.accessLevel === DocumentAccessLevelEnum.VIEWER) {
      throw new ForbiddenException(
        'VIEWER access level cannot create or edit comments',
      );
    }
  }

  private async isDocumentModerator(
    ctx: ReturnType<DocumentCommentService['getCommentContext']>,
    document: DocumentEntity,
    entityManager?: EntityManager,
  ): Promise<boolean> {
    if (ctx.isOrgAdmin) {
      return true;
    }

    if (
      document.status === DocumentStatusEnum.ACTIVE &&
      document.creatorMembershipId === ctx.actorMembership.id
    ) {
      return true;
    }

    const grant = await (
      entityManager?.getTreeRepository(DocumentPermissionEntity) ??
      this.permissionRepo
    ).findOne({
      where: {
        documentId: document.id,
        organisationMembershipId: ctx.actorMembership.id,
        isDeleted: false,
      },
    });

    return grant?.accessLevel === DocumentAccessLevelEnum.MANAGER;
  }

  private async loadActiveDocumentOrThrow(
    documentId: string,
    organisationId: string | undefined,
    entityManager?: EntityManager,
  ): Promise<DocumentEntity> {
    if (!organisationId) {
      throw new NotFoundException('Document not found');
    }

    const doc = await (
      entityManager?.getRepository(DocumentEntity) ?? this.documentRepo
    ).findOne({
      where: {
        id: documentId,
        organisationId,
        isDeleted: false,
      },
    });

    if (!doc) {
      throw new NotFoundException('Document not found');
    }

    return doc;
  }

  private async loadActiveCommentOrThrow(
    commentId: string,
    documentId: string,
    organisationId: string,
    entityManager?: EntityManager,
  ): Promise<DocumentCommentEntity> {
    const comment = await (
      entityManager?.getRepository(DocumentCommentEntity) ?? this.commentRepo
    ).findOne({
      where: {
        id: commentId,
        document: { id: documentId, organisationId },

        isDeleted: false,
      },
    });

    if (!comment) {
      throw new NotFoundException('Comment not found');
    }

    return comment;
  }

  private toResponse(
    comment: DocumentCommentEntity,
  ): DocumentCommentResponseDto {
    return {
      id: comment.id,
      documentId: comment.documentId,
      authorMembershipId: comment.authorMembershipId,
      ...(comment?.authorMembership?.user && {
        author: {
          firstName: comment.authorMembership.user.firstName,
          lastName: comment.authorMembership.user.lastName,
        },
      }),
      content: comment.content,
      editedAt: comment.editedAt ?? null,
      createdAt: comment.createdAt,
      updatedAt: comment.updatedAt,
    };
  }
}
