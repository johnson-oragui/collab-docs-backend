import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { DocumentService } from './document.service';
import { type Request as ExRequest } from 'express';
import { uuidv7 } from 'uuidv7';
import { CreateDocumentDto } from './dto/document.add.dto';
import { CustomJwtAuthGuard } from '@/commons/guards/jwt.auth.guard';
import { PermissionGuard } from '@/commons/guards/permission.guard';
import { RequirePermissions } from '@/commons/decorators/require-permissions.decorator';
import { PermissionEnum } from '@/permissions/permission.registry';
import { DocumentStatusEnum } from '@/database/database.enums';
import { ListDocumentsQueryDto } from './dto/document.list.dto';
import {
  UpdateDocumentDto,
  UpsertDocumentPermissionDto,
} from './dto/document.update.dto';
import { PublishDocumentDto } from './dto/document.publish.dto';

@ApiTags('Documents')
@Controller('api/v1/documents')
@ApiBearerAuth('bearer')
@ApiCookieAuth(process.env.AUTH_COOKIE_NAME)
export class DocumentController {
  constructor(private readonly documentService: DocumentService) {}

  @Post()
  @HttpCode(201)
  @UseGuards(CustomJwtAuthGuard, PermissionGuard)
  @RequirePermissions(PermissionEnum.DOCUMENT.CREATE)
  @ApiOperation({ summary: 'Creates a new private Document' })
  @ApiCreatedResponse({
    summary: 'Document created successfully.',
    description: 'Document created successfully.',
    example: {
      success: true,
      message: 'Document created successfully.',
      data: {
        id: uuidv7(),
        organisationId: uuidv7(),
        creatorMembershipId: uuidv7(),
        title: 'Some title',
        content: null,
        status: DocumentStatusEnum.PRIVATE,
        previousStatus: null,
        roleId: null,
        isDeleted: false,
        deletedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    },
  })
  async createDocument(
    @Req() request: ExRequest,
    @Body() dto: CreateDocumentDto,
  ) {
    return await this.documentService.createDocument(request, dto);
  }

  @Get(':documentId')
  @HttpCode(200)
  @UseGuards(CustomJwtAuthGuard, PermissionGuard)
  @RequirePermissions(PermissionEnum.DOCUMENT.READ)
  @ApiOperation({ summary: 'Retrieves a Document' })
  @ApiCreatedResponse({
    summary: 'Document retrieved successfully.',
    description: 'Document retrieved successfully.',
    example: {
      success: true,
      message: 'Document retrieved successfully.',
      data: {
        id: uuidv7(),
        organisationId: uuidv7(),
        creatorMembershipId: uuidv7(),
        title: 'Some title',
        content: null,
        status: DocumentStatusEnum.PRIVATE,
        previousStatus: null,
        roleId: null,
        isDeleted: false,
        deletedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    },
  })
  async getDocumentById(
    @Req() request: ExRequest,
    @Param('documentId', new ParseUUIDPipe({ version: '7' }))
    documentId: string,
  ) {
    return await this.documentService.getDocumentById(request, documentId);
  }

  @Get()
  @HttpCode(200)
  @UseGuards(CustomJwtAuthGuard, PermissionGuard)
  @RequirePermissions(PermissionEnum.DOCUMENT.READ)
  @ApiOperation({ summary: 'Retrieves alist of Document' })
  @ApiCreatedResponse({
    summary: 'Documents retrieved successfully.',
    description: 'Documents retrieved successfully.',
    example: {
      success: true,
      message: 'Documents retrieved successfully.',
      data: [
        {
          id: uuidv7(),
          organisationId: uuidv7(),
          creatorMembershipId: uuidv7(),
          title: 'Some title',
          content: null,
          status: DocumentStatusEnum.PRIVATE,
          previousStatus: null,
          roleId: null,
          isDeleted: false,
          deletedAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ],
    },
  })
  async listDocuments(
    @Req() request: ExRequest,
    @Query()
    queryDto: ListDocumentsQueryDto,
  ) {
    return await this.documentService.listDocuments(request, queryDto);
  }

  @Patch(':documentId')
  @HttpCode(201)
  @UseGuards(CustomJwtAuthGuard, PermissionGuard)
  @RequirePermissions(PermissionEnum.DOCUMENT.UPDATE)
  @ApiOperation({ summary: 'Updates a Document' })
  @ApiCreatedResponse({
    summary: 'Document updated successfully.',
    description: 'Document updated successfully.',
    example: {
      success: true,
      message: 'Document updated successfully.',
      data: {
        id: uuidv7(),
        organisationId: uuidv7(),
        creatorMembershipId: uuidv7(),
        title: 'Some title',
        content: null,
        status: DocumentStatusEnum.PRIVATE,
        previousStatus: null,
        roleId: null,
        isDeleted: false,
        deletedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    },
  })
  async updateDocument(
    @Req() request: ExRequest,
    @Body() dto: UpdateDocumentDto,
    @Param('documentId', new ParseUUIDPipe({ version: '7' }))
    documentId: string,
  ) {
    return await this.documentService.updateDocument(request, documentId, dto);
  }

  @Post(':documentId/publish')
  @HttpCode(201)
  @UseGuards(CustomJwtAuthGuard, PermissionGuard)
  @RequirePermissions(PermissionEnum.DOCUMENT.CREATE)
  @ApiOperation({ summary: 'Publishes a Document from PRIVATE to ACTIVE' })
  @ApiCreatedResponse({
    summary: 'Document published successfully.',
    description: 'Document published successfully.',
    example: {
      success: true,
      message: 'Document published successfully.',
      data: {
        id: uuidv7(),
        organisationId: uuidv7(),
        creatorMembershipId: uuidv7(),
        title: 'Some title',
        content: null,
        status: DocumentStatusEnum.PRIVATE,
        previousStatus: null,
        roleId: null,
        isDeleted: false,
        deletedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    },
  })
  async publishDocument(
    @Req() request: ExRequest,
    @Body() dto: PublishDocumentDto,
    @Param('documentId', new ParseUUIDPipe({ version: '7' }))
    documentId: string,
  ) {
    return await this.documentService.publishDocument(request, documentId, dto);
  }

  @Post(':documentId/archive')
  @HttpCode(201)
  @UseGuards(CustomJwtAuthGuard, PermissionGuard)
  @RequirePermissions(PermissionEnum.DOCUMENT.ARCHIVE)
  @ApiOperation({ summary: 'Archive a Document' })
  @ApiCreatedResponse({
    summary: 'Document archived successfully.',
    description: 'Document archived successfully.',
    example: {
      success: true,
      message: 'Document archived successfully.',
      data: {
        id: uuidv7(),
        organisationId: uuidv7(),
        creatorMembershipId: uuidv7(),
        title: 'Some title',
        content: null,
        status: DocumentStatusEnum.PRIVATE,
        previousStatus: null,
        roleId: null,
        isDeleted: false,
        deletedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    },
  })
  async archiveDocument(
    @Req() request: ExRequest,
    @Param('documentId', new ParseUUIDPipe({ version: '7' }))
    documentId: string,
  ) {
    return await this.documentService.archiveDocument(request, documentId);
  }

  @Post(':documentId/archive/restore')
  @HttpCode(201)
  @UseGuards(CustomJwtAuthGuard, PermissionGuard)
  @RequirePermissions(PermissionEnum.DOCUMENT.RESTORE)
  @ApiOperation({ summary: 'Restore an archived  Document' })
  @ApiCreatedResponse({
    summary: 'Document restored from archive successfully.',
    description: 'Document restored from archive successfully.',
    example: {
      success: true,
      message: 'Document restored from archive  successfully.',
      data: {
        id: uuidv7(),
        organisationId: uuidv7(),
        creatorMembershipId: uuidv7(),
        title: 'Some title',
        content: null,
        status: DocumentStatusEnum.PRIVATE,
        previousStatus: null,
        roleId: null,
        isDeleted: false,
        deletedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    },
  })
  async restoreFromArchive(
    @Req() request: ExRequest,
    @Param('documentId', new ParseUUIDPipe({ version: '7' }))
    documentId: string,
  ) {
    return await this.documentService.restoreFromArchive(request, documentId);
  }

  @Delete(':documentId/trash')
  @HttpCode(200)
  @UseGuards(CustomJwtAuthGuard, PermissionGuard)
  @RequirePermissions(PermissionEnum.DOCUMENT.DELETE)
  @ApiOperation({ summary: 'Restore an archived  Document' })
  @ApiCreatedResponse({
    summary: 'Document trashed  successfully.',
    description: 'Document trashed  successfully.',
    example: {
      success: true,
      message: 'Document trashed successfully.',
      data: {
        id: uuidv7(),
        organisationId: uuidv7(),
        creatorMembershipId: uuidv7(),
        title: 'Some title',
        content: null,
        status: DocumentStatusEnum.PRIVATE,
        previousStatus: null,
        roleId: null,
        isDeleted: false,
        deletedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    },
  })
  async softDeleteDocument(
    @Req() request: ExRequest,
    @Param('documentId', new ParseUUIDPipe({ version: '7' }))
    documentId: string,
  ) {
    return await this.documentService.softDeleteDocument(request, documentId);
  }

  @Post(':documentId/trash/restore')
  @HttpCode(201)
  @UseGuards(CustomJwtAuthGuard, PermissionGuard)
  @RequirePermissions(PermissionEnum.DOCUMENT.RESTORE)
  @ApiOperation({ summary: 'Restores a trashed Document' })
  @ApiCreatedResponse({
    summary: 'Document restored from trash successfully.',
    description: 'Document restored from trash successfully.',
    example: {
      success: true,
      message: 'Document restored from trash  successfully.',
      data: {
        id: uuidv7(),
        organisationId: uuidv7(),
        creatorMembershipId: uuidv7(),
        title: 'Some title',
        content: null,
        status: DocumentStatusEnum.PRIVATE,
        previousStatus: null,
        roleId: null,
        isDeleted: false,
        deletedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    },
  })
  async restoreFromTrash(
    @Req() request: ExRequest,
    @Param('documentId', new ParseUUIDPipe({ version: '7' }))
    documentId: string,
  ) {
    return await this.documentService.restoreFromTrash(request, documentId);
  }

  @Post(':documentId/permissions')
  @HttpCode(201)
  @UseGuards(CustomJwtAuthGuard, PermissionGuard)
  @RequirePermissions(PermissionEnum.DOCUMENT.CREATE)
  @ApiOperation({ summary: 'Grants permission to Document' })
  @ApiCreatedResponse({
    summary: 'Document permission(s) granted successfully.',
    description: 'Document permission(s) granted successfully.',
    example: {
      success: true,
      message: 'Document permission(s) granted  successfully.',
      data: {
        id: uuidv7(),
        documentId: uuidv7(),
        organisationMembershipId: uuidv7(),
        grantedByMembershipId: uuidv7(),
        accessLevel: 'VIEWER',
      },
    },
  })
  async grantPermission(
    @Req() request: ExRequest,
    @Param('documentId', new ParseUUIDPipe({ version: '7' }))
    documentId: string,
    @Body() dto: UpsertDocumentPermissionDto,
  ) {
    return await this.documentService.grantPermission(request, documentId, dto);
  }

  @Post(':documentId/permissions/revoke/:targetMemberId')
  @HttpCode(201)
  @UseGuards(CustomJwtAuthGuard, PermissionGuard)
  @RequirePermissions(PermissionEnum.DOCUMENT.CREATE)
  @ApiOperation({ summary: 'Revoke permission to Document' })
  @ApiCreatedResponse({
    summary: 'Document permission(s) revoked successfully.',
    description: 'Document permission(s) revoked successfully.',
    example: {
      success: true,
      message: 'Document permission revoked successfully.',
      data: { revoked: true },
    },
  })
  async revokePermission(
    @Req() request: ExRequest,
    @Param('documentId', new ParseUUIDPipe({ version: '7' }))
    documentId: string,
    @Param('targetMemberId', new ParseUUIDPipe({ version: '7' }))
    targetMemberId: string,
  ) {
    return await this.documentService.revokePermission(
      request,
      documentId,
      targetMemberId,
    );
  }
}
