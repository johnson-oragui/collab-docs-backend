import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DocumentEntity } from './document.entity';
import { DocumentAccessService } from './document-access.service';
import { DocumentLifecycleService } from './document-lifecycle-service';
import { DocumentPermissionModule } from '@/document-permissions/document-permission.module';
import { DocumentService } from './document.service';
import { DocumentController } from './document.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([DocumentEntity]),
    DocumentPermissionModule,
  ],
  providers: [DocumentAccessService, DocumentLifecycleService, DocumentService],
  controllers: [DocumentController],
})
export class DocumentModule {}
