import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DocumentCommentEntity } from './document-comment.entity';
import { DocumentCommentService } from './document-comment.service';
import { DocumentCommentController } from './document-comment.controller';
import { DocumentEntity } from '@/document/document.entity';
import { DocumentPermissionEntity } from '@/document-permissions/document-permission.entity';
import { DocumentAccessService } from '@/document/document-access.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      DocumentCommentEntity,
      DocumentEntity,
      DocumentPermissionEntity,
    ]),
  ],
  providers: [DocumentCommentService, DocumentAccessService],
  controllers: [DocumentCommentController],
})
export class DocumentCommentModule {}
