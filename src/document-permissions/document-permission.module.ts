import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DocumentPermissionEntity } from './document-permission.entity';
import { DocumentEntity } from '@/document/document.entity';
import { DocumentPermissionService } from './document-permissions.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([DocumentPermissionEntity, DocumentEntity]),
  ],
  exports: [TypeOrmModule, DocumentPermissionService],
  providers: [DocumentPermissionService],
})
export class DocumentPermissionModule {}
