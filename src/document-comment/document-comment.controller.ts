import { CustomJwtAuthGuard } from '@/commons/guards/jwt.auth.guard';
import { PermissionGuard } from '@/commons/guards/permission.guard';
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
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { DocumentCommentService } from './document-comment.service';
import { RequirePermissions } from '@/commons/decorators/require-permissions.decorator';
import { PermissionEnum } from '@/permissions/permission.registry';
import { CreateDocumentCommentDto } from './dto/document-comment.create.dto';
import { type Request as ExRequest } from 'express';
import { uuidv7 } from 'uuidv7';
import { QueryDto } from '@/commons/dtos/query.dto';
import { UpdateDocumentCommentDto } from './dto/document-comment.update.dto';

@ApiTags('Document -> Comments')
@Controller('api/v1/documents/:documentId/comments')
@ApiBearerAuth('bearer')
@ApiCookieAuth(process.env.AUTH_COOKIE_NAME)
@UseGuards(CustomJwtAuthGuard, PermissionGuard)
export class DocumentCommentController {
  constructor(private readonly commentService: DocumentCommentService) {}

  @Post()
  @HttpCode(201)
  @RequirePermissions(PermissionEnum.DOCUMENT.CREATE)
  @ApiOperation({ summary: 'Creates a comment on a document' })
  @ApiCreatedResponse({
    description: 'Comment created successfully.',
    example: {
      data: {
        id: uuidv7(),
        documentId: uuidv7(),
        authorMembershipId: uuidv7(),
        content: 'conent here',
        editedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      message: 'Comment created successfully.',
      success: true,
    },
  })
  async createComment(
    @Req() request: ExRequest,
    @Param('documentId', new ParseUUIDPipe({ version: '7' }))
    documentId: string,
    @Body() dto: CreateDocumentCommentDto,
  ) {
    return await this.commentService.createComment(request, documentId, dto);
  }

  @Get()
  @HttpCode(200)
  @RequirePermissions(PermissionEnum.DOCUMENT.READ)
  @ApiOperation({ summary: 'Lists comments for a document' })
  @ApiOkResponse({
    description: 'Comments retrieved successfully.',
    example: {
      data: [
        {
          id: uuidv7(),
          documentId: uuidv7(),
          authorMembershipId: uuidv7(),
          content: 'conent here',
          editedAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ],
      message: 'Comment retrieved successfully.',
      success: true,
    },
  })
  async listComments(
    @Req() request: ExRequest,
    @Param('documentId', new ParseUUIDPipe({ version: '7' }))
    documentId: string,
    @Query() query: QueryDto,
  ) {
    return await this.commentService.listComments(request, documentId, query);
  }

  @Patch(':commentId')
  @HttpCode(200)
  @RequirePermissions(PermissionEnum.DOCUMENT.CREATE)
  @ApiOperation({ summary: 'Updates a comment and records editedAt' })
  @ApiOkResponse({
    description: 'Comment updated successfully.',
    example: {
      data: {
        id: uuidv7(),
        documentId: uuidv7(),
        authorMembershipId: uuidv7(),
        content: 'conent here',
        editedAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      message: 'Comment updated successfully.',
      success: true,
    },
  })
  async updateComment(
    @Req() request: ExRequest,
    @Param('documentId', new ParseUUIDPipe({ version: '7' }))
    documentId: string,
    @Param('commentId', new ParseUUIDPipe({ version: '7' }))
    commentId: string,
    @Body() dto: UpdateDocumentCommentDto,
  ) {
    return await this.commentService.updateComment(
      request,
      documentId,
      commentId,
      dto,
    );
  }

  @Delete(':commentId')
  @HttpCode(200)
  @RequirePermissions(PermissionEnum.DOCUMENT.DELETE)
  @ApiOperation({ summary: 'Deletes a comment as author or moderator' })
  @ApiOkResponse({
    description: 'Comment deleted successfully.',
    example: { deleted: true },
  })
  async deleteComment(
    @Req() request: ExRequest,
    @Param('documentId', new ParseUUIDPipe({ version: '7' }))
    documentId: string,
    @Param('commentId', new ParseUUIDPipe({ version: '7' }))
    commentId: string,
  ) {
    return await this.commentService.deleteComment(
      request,
      documentId,
      commentId,
    );
  }
}
