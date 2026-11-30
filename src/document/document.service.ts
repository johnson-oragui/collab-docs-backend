import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, FindOptionsWhere, Repository } from 'typeorm';

import { ApiResponseDto } from '@/commons/dtos/api-response.dto';
import {
  DocumentStatusEnum,
  OrganisationMembershipStatusEnum,
  RoleEnum,
  type TDocumentStatusEnum,
} from '@/database/database.enums';
import { DocumentPermissionEntity } from '@/document-permissions/document-permission.entity';

import { OrganisationMembershipEntity } from '@/organisation-memberships/organisation-memberships.entity';
import { PermissionEnum } from '@/permissions/permission.registry';
import { DocumentEntity } from './document.entity';
import { DocumentAccessService } from './document-access.service';
import { DocumentPermissionService } from '@/document-permissions/document-permissions.service';
import { DocumentLifecycleService } from './document-lifecycle-service';
import { CreateDocumentDto } from './dto/document.add.dto';
import {
  DocumentResponseDto,
  ListDocumentsQueryDto,
} from './dto/document.list.dto';
import { DocumentActionEnum } from '@/commons/enums';
import {
  IPaginationMetaDto,
  PaginationMetaDto,
} from '@/commons/dtos/pagination-meta.dto';
import {
  UpdateDocumentDto,
  UpsertDocumentPermissionDto,
} from './dto/document.update.dto';
import { PublishDocumentDto } from './dto/document.publish.dto';
import { DocumentPermissionResponseDto } from '@/document-permissions/dto/document-permission.dto';
import { Request as ExRequest } from 'express';
import { handleServiceMethodError } from '@/commons/util/errorHandler';
import { asyncStore } from '@/commons/storage/async-storage';
import { OrganisationEntity } from '@/organisations/organisations.entity';

@Injectable()
export class DocumentService {
  constructor(
    @InjectRepository(DocumentEntity)
    private readonly documentRepo: Repository<DocumentEntity>,
    @InjectRepository(DocumentPermissionEntity)
    private readonly documentPermissionRepo: Repository<DocumentPermissionEntity>,
    @InjectRepository(OrganisationMembershipEntity)
    private readonly membershipRepo: Repository<OrganisationMembershipEntity>,

    @InjectDataSource() private readonly dataSource: DataSource,

    private readonly accessService: DocumentAccessService,
    private readonly permissionService: DocumentPermissionService,
    private readonly lifecycleService: DocumentLifecycleService,
  ) {}

  private getDocumentRequestContext(request: ExRequest, documentId?: string) {
    return {
      organisationId:
        request.decodedUser?.organisationId ?? request.organisation?.id,
      actorMembership: {
        ...request.membership,
        organisationId:
          request.decodedUser?.organisationId ?? request.organisation?.id,
      },
      organisation: request.organisation,
      isOrgAdmin: request.membership.role.name === RoleEnum.ORG_ADMIN,
      findMembershipById: (membershipId: string) => {
        return this.membershipRepo.findOne({
          where: { id: membershipId },
          relations: { organisation: true },
        });
      },
      creatorMembershipActive: async (docId?: string) => {
        return (
          (
            await this.membershipRepo.findOne({
              where: { createdDocuments: { id: documentId ?? docId } },
            })
          )?.status === OrganisationMembershipStatusEnum.ACTIVE
        );
      },
    };
  }

  async createDocument(
    request: ExRequest,
    dto: CreateDocumentDto,
  ): Promise<ApiResponseDto<DocumentResponseDto>> {
    try {
      const ctx = this.getDocumentRequestContext(request);

      const creatorMembershipId = ctx.actorMembership.id;

      const entity = this.documentRepo.create({
        organisationId: ctx.organisationId,
        creatorMembershipId,
        title: dto.title.trim(),
        content: dto.content ?? null,
        status: DocumentStatusEnum.PRIVATE,
        previousStatus: null,
        roleId: dto.roleId ?? null,
        isDeleted: false,
        deletedAt: null,
        requestId: asyncStore.getStore()?.requestId,
      });

      const saved = await this.documentRepo.save(entity as DocumentEntity);

      return new ApiResponseDto({
        success: true,
        message: 'Document created successfully.',
        data: this.toDocumentResponse(saved),
      });
    } catch (error) {
      return handleServiceMethodError(error, 'Failed to create new Document');
    }
  }

  async getDocumentById(
    request: ExRequest,
    documentId: string,
  ): Promise<ApiResponseDto<DocumentResponseDto>> {
    try {
      const ctx = this.getDocumentRequestContext(
        request,

        documentId,
      );
      const document = await this.loadOrgDocumentOrThrow(
        documentId,
        ctx.organisationId!,
        { includeDeleted: false },
      );

      await this.accessService.assertAccess({
        document,
        actorMembership: ctx.actorMembership,
        action: DocumentActionEnum.READ,
        hasOrgPermission: true,
        isOrgAdmin: ctx.isOrgAdmin,
        creatorMembershipActive: await this.isCreatorActiveIfPrivate(
          ctx,
          document,
        ),
      });

      return new ApiResponseDto({
        success: true,
        message: 'Document retrieved successfully.',
        data: this.toDocumentResponse(document),
      });
    } catch (error) {
      return handleServiceMethodError(error, 'Failed to retrieve Document');
    }
  }

  async listDocuments(
    request: ExRequest,
    query: ListDocumentsQueryDto,
  ): Promise<ApiResponseDto<DocumentResponseDto[], IPaginationMetaDto>> {
    try {
      const ctx = this.getDocumentRequestContext(request, undefined);
      this.assertMembershipInOrg(ctx.actorMembership, ctx.organisationId!);

      const page = query.page ?? 1;
      const limit = query.limit ?? 10;

      const where: FindOptionsWhere<DocumentEntity> = {
        organisationId: ctx.organisationId,
        isDeleted: false,
      };
      if (query.status) {
        where.status = query.status;
      }

      const documents = await this.documentRepo.find({
        where,
        order: { createdAt: 'DESC' } as never,
      });

      const visible: DocumentResponseDto[] = [];
      for (const doc of documents) {
        const decision = await this.accessService.evaluateAccess({
          document: doc,
          actorMembership: ctx.actorMembership,
          action: DocumentActionEnum.READ,
          hasOrgPermission: true,
          isOrgAdmin: ctx.isOrgAdmin,
          creatorMembershipActive:
            doc.status === DocumentStatusEnum.PRIVATE
              ? await ctx.creatorMembershipActive(doc.id)
              : true,
        });
        if (decision.allowed) {
          visible.push(this.toDocumentResponse(doc));
        }
      }

      const total = visible.length;
      const totalPages = Math.max(1, Math.ceil(total / limit));
      const offset = (page - 1) * limit;
      const paginatedData = visible.slice(offset, offset + limit);

      const meta = new PaginationMetaDto({
        page,
        total,
        limit,
        totalPages,
        hasNextPage: page < totalPages,
        hasPreviousPage: page > 1,
      });

      return new ApiResponseDto<DocumentResponseDto[], IPaginationMetaDto>({
        success: true,
        message: 'Documents retrieved successfully.',
        data: paginatedData,
        meta,
      });
    } catch (error) {
      return handleServiceMethodError(error, 'Failed to list Documents');
    }
  }

  async updateDocument(
    request: ExRequest,
    documentId: string,
    dto: UpdateDocumentDto,
  ): Promise<ApiResponseDto<DocumentResponseDto>> {
    try {
      const ctx = this.getDocumentRequestContext(
        request,

        documentId,
      );
      const document = await this.loadOrgDocumentOrThrow(
        documentId,
        ctx.organisationId!,
        { includeDeleted: false },
      );

      await this.accessService.assertAccess({
        document,
        actorMembership: ctx.actorMembership,
        action: DocumentActionEnum.EDIT,
        hasOrgPermission: true,
        isOrgAdmin: ctx.isOrgAdmin,
        creatorMembershipActive: await this.isCreatorActiveIfPrivate(
          ctx,
          document,
        ),
      });

      if (dto.title !== undefined) {
        document.title = dto.title.trim();
      }
      if (dto.content !== undefined) {
        document.content = dto.content;
      }
      document.requestId = asyncStore.getStore()?.requestId ?? null;

      const saved = await this.documentRepo.save(document);

      return new ApiResponseDto({
        success: true,
        message: 'Document updated successfully.',
        data: this.toDocumentResponse(saved),
      });
    } catch (error) {
      return handleServiceMethodError(error, 'Failed to update Document');
    }
  }

  async publishDocument(
    request: ExRequest,
    documentId: string,
    dto: PublishDocumentDto = {},
  ): Promise<ApiResponseDto<DocumentResponseDto>> {
    try {
      const ctx = this.getDocumentRequestContext(
        request,

        documentId,
      );
      const document = await this.loadOrgDocumentOrThrow(
        documentId,
        ctx.organisationId!,
        { includeDeleted: false },
      );

      const updated = await this.lifecycleService.publishDocument({
        document,
        actorMembership: ctx.actorMembership,
        hasOrgPermission: true,
        creatorMembershipActive: await this.isCreatorActiveIfPrivate(
          ctx,
          document,
        ),
        roleId: dto.roleId,
      });

      return new ApiResponseDto({
        success: true,
        message: 'Document published to ACTIVE.',
        data: this.toDocumentResponse(updated),
      });
    } catch (error) {
      return handleServiceMethodError(error, 'Failed to publish Document');
    }
  }

  async archiveDocument(
    request: ExRequest,
    documentId: string,
  ): Promise<ApiResponseDto<DocumentResponseDto>> {
    try {
      const ctx = this.getDocumentRequestContext(
        request,

        documentId,
      );
      const document = await this.loadOrgDocumentOrThrow(
        documentId,
        ctx.organisationId!,
        { includeDeleted: false },
      );

      const updated = await this.lifecycleService.archiveDocument({
        document,
        actorMembership: ctx.actorMembership,
        hasOrgPermission: true,
        isOrgAdmin: ctx.isOrgAdmin,
        creatorMembershipActive: await this.isCreatorActiveIfPrivate(
          ctx,
          document,
        ),
      });

      return new ApiResponseDto({
        success: true,
        message: 'Document archived successfully.',
        data: this.toDocumentResponse(updated),
      });
    } catch (error) {
      return handleServiceMethodError(error, 'Failed to archive Document');
    }
  }

  async restoreFromArchive(
    request: ExRequest,
    documentId: string,
  ): Promise<ApiResponseDto<DocumentResponseDto>> {
    try {
      const ctx = this.getDocumentRequestContext(
        request,

        documentId,
      );
      const document = await this.loadOrgDocumentOrThrow(
        documentId,
        ctx.organisationId!,
        { includeDeleted: false },
      );
      const updated = await this.lifecycleService.restoreFromArchive({
        document,
        actorMembership: ctx.actorMembership,
        hasOrgPermission: true,
        isOrgAdmin: ctx.isOrgAdmin,
        creatorMembershipActive: await this.isCreatorActiveIfPrivate(
          ctx,
          document,
        ),
      });

      return new ApiResponseDto({
        success: true,
        message: 'Document restored from archive.',
        data: this.toDocumentResponse(updated),
      });
    } catch (error) {
      return handleServiceMethodError(error, 'Failed to restore from archive');
    }
  }

  async softDeleteDocument(
    request: ExRequest,
    documentId: string,
  ): Promise<ApiResponseDto<DocumentResponseDto>> {
    try {
      const ctx = this.getDocumentRequestContext(request, documentId);
      const document = await this.loadOrgDocumentOrThrow(
        documentId,
        ctx.organisationId!,
        { includeDeleted: false },
      );

      const updated = await this.lifecycleService.moveToTrash({
        document,
        actorMembership: ctx.actorMembership,
        hasOrgPermission: true,
        isOrgAdmin: ctx.isOrgAdmin,
        creatorMembershipActive: await this.isCreatorActiveIfPrivate(
          ctx,
          document,
        ),
      });

      return new ApiResponseDto({
        success: true,
        message: 'Document moved to trash.',
        data: this.toDocumentResponse(updated),
      });
    } catch (error) {
      return handleServiceMethodError(error, 'Failed to Remove Document');
    }
  }

  async restoreFromTrash(
    request: ExRequest,
    documentId: string,
  ): Promise<ApiResponseDto<DocumentResponseDto>> {
    try {
      const ctx = this.getDocumentRequestContext(
        request,

        documentId,
      );

      if (!ctx.organisation) {
        ctx.organisation = await this.dataSource
          .getRepository(OrganisationEntity)
          .findOne({ where: { id: ctx.organisationId } });
        if (!ctx.organisation)
          throw new BadRequestException(
            'Organisation context is required to restore from trash',
          );
      }

      const document = await this.loadOrgDocumentOrThrow(
        documentId,
        ctx.organisationId!,
        { includeDeleted: true },
      );

      const updated = await this.lifecycleService.restoreFromTrash({
        document,
        actorMembership: ctx.actorMembership,
        organisation: ctx.organisation,
        hasOrgPermission: true,
        isOrgAdmin: ctx.isOrgAdmin,
        creatorMembershipActive: await this.isCreatorActiveIfPrivate(
          ctx,
          document,
        ),
      });

      return new ApiResponseDto({
        success: true,
        message: 'Document restored from trash.',
        data: this.toDocumentResponse(updated),
      });
    } catch (error) {
      return handleServiceMethodError(error, 'Failed to restore from trash');
    }
  }

  async grantPermission(
    request: ExRequest,
    documentId: string,
    dto: UpsertDocumentPermissionDto,
  ): Promise<ApiResponseDto<DocumentPermissionResponseDto>> {
    try {
      const ctx = this.getDocumentRequestContext(
        request,

        documentId,
      );
      const document = await this.loadOrgDocumentOrThrow(
        documentId,
        ctx.organisationId!,
        { includeDeleted: false },
      );

      if (!ctx.findMembershipById) {
        throw new BadRequestException(
          'Membership resolver is required to grant permissions',
        );
      }

      const targetMembership = await ctx.findMembershipById(dto.membershipId);
      if (!targetMembership) {
        throw new NotFoundException('Target organisation membership not found');
      }

      const saved = await this.permissionService.grantOrUpdatePermission({
        document,
        actorMembership: ctx.actorMembership,
        targetMembership,
        accessLevel: dto.accessLevel,
        hasOrgManagePermission: true,
        isOrgAdmin: ctx.isOrgAdmin,
        creatorMembershipActive: await this.isCreatorActiveIfPrivate(
          ctx,
          document,
        ),
      });

      return new ApiResponseDto({
        success: true,
        message: 'Document permission granted successfully.',
        data: this.toPermissionResponse(saved),
      });
    } catch (error) {
      return handleServiceMethodError(error, 'Failed to grant permission');
    }
  }

  // TODO: Ensure that admins can access a document when members are removed.
  // or goto remove membersship and update all private documents of the user
  // scoped to the current org to active and add all org-admins with create privilege to the document

  async revokePermission(
    request: ExRequest,
    documentId: string,
    targetMembershipId: string,
  ): Promise<ApiResponseDto<{ revoked: boolean }>> {
    try {
      const ctx = this.getDocumentRequestContext(
        request,

        documentId,
      );
      const document = await this.loadOrgDocumentOrThrow(
        documentId,
        ctx.organisationId!,
        { includeDeleted: false },
      );

      const result = await this.permissionService.revokePermission({
        document,
        targetMembershipId,
        actorMembership: ctx.actorMembership,
        hasOrgManagePermission: true,
        isOrgAdmin: ctx.isOrgAdmin,
        creatorMembershipActive: await this.isCreatorActiveIfPrivate(
          ctx,
          document,
        ),
      });

      return new ApiResponseDto({
        success: true,
        message: 'Document permission revoked successfully.',
        data: result,
      });
    } catch (error) {
      return handleServiceMethodError(error, 'Failed to revoke permission');
    }
  }

  private async isCreatorActiveIfPrivate(
    ctx: ReturnType<DocumentService['getDocumentRequestContext']>,
    document: DocumentEntity,
  ): Promise<boolean> {
    if (document.status !== DocumentStatusEnum.PRIVATE) {
      return true;
    }
    return ctx.creatorMembershipActive(document.id);
  }

  private async loadOrgDocumentOrThrow(
    documentId: string,
    organisationId: string,
    opts: { includeDeleted: boolean },
  ): Promise<DocumentEntity> {
    const where: FindOptionsWhere<DocumentEntity> = {
      id: documentId,
      organisationId,
    };
    if (!opts.includeDeleted) {
      where.isDeleted = false;
    }

    const doc = await this.documentRepo.findOne({
      where,
    });

    if (!doc) {
      throw new NotFoundException('Document not found');
    }

    return doc;
  }

  private assertMembershipInOrg(
    membership: OrganisationMembershipEntity,
    organisationId: string,
  ): void {
    const membershipOrgId =
      (
        membership as unknown as {
          organisationId?: string;
          organisation?: { id?: string };
        }
      ).organisationId ?? membership.organisation?.id;

    if (!membershipOrgId || membershipOrgId !== organisationId) {
      throw new ForbiddenException(
        'Membership does not belong to target organisation',
      );
    }
  }

  private toDocumentResponse(doc: DocumentEntity): DocumentResponseDto {
    return {
      id: doc.id,
      organisationId: doc.organisationId,
      creatorMembershipId: doc.creatorMembershipId,
      title: doc.title,
      content: doc.content ?? null,
      status: doc.status as TDocumentStatusEnum,
      previousStatus:
        (doc.previousStatus as TDocumentStatusEnum | null) ?? null,
      roleId: doc.roleId ?? null,
      isDeleted: Boolean(doc.isDeleted),
      deletedAt: doc.deletedAt ?? null,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    };
  }

  private toPermissionResponse(
    perm: DocumentPermissionEntity,
  ): DocumentPermissionResponseDto {
    return {
      id: perm.id,
      documentId: perm.documentId,
      organisationMembershipId: perm.organisationMembershipId,
      accessLevel: perm.accessLevel,
      grantedByMembershipId: perm.grantedByMembershipId ?? null,
    };
  }
}
