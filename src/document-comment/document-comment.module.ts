import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DocumentCommentEntity } from './document-comment.entity';

@Module({ imports: [TypeOrmModule.forFeature([DocumentCommentEntity])] })
export class DocumentCommentModule {}
