import {
  DocumentStatusEnum,
  type TDocumentStatusEnum,
} from '@/database/database.enums';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, Max, Min } from 'class-validator';
import { uuidv7 } from 'uuidv7';

export class ListDocumentsQueryDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  declare page?: number;

  @ApiPropertyOptional({ default: 10, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  declare limit?: number;

  @ApiPropertyOptional({
    enum: DocumentStatusEnum,
    description: 'Filter by document status (PRIVATE, ACTIVE, ARCHIVED)',
  })
  @IsOptional()
  @IsEnum(DocumentStatusEnum)
  declare status?: TDocumentStatusEnum;
}

export class DocumentResponseDto {
  @ApiProperty({ example: uuidv7() })
  declare id: string;

  @ApiProperty({ example: uuidv7() })
  declare organisationId: string;

  @ApiProperty({ example: uuidv7() })
  declare creatorMembershipId: string;

  @ApiProperty({ example: 'title' })
  declare title: string;

  @ApiPropertyOptional({ nullable: true })
  declare content: string | null;

  @ApiProperty({ enum: DocumentStatusEnum, example: DocumentStatusEnum.ACTIVE })
  declare status: TDocumentStatusEnum;

  @ApiPropertyOptional({
    enum: DocumentStatusEnum,
    nullable: true,
    example: DocumentStatusEnum.ARCHIVED,
  })
  declare previousStatus: TDocumentStatusEnum | null;

  @ApiPropertyOptional({ nullable: true, example: uuidv7() })
  declare roleId: string | null;

  @ApiProperty({ example: false })
  declare isDeleted: boolean;

  @ApiPropertyOptional({ nullable: true, example: new Date() })
  declare deletedAt: Date | null;

  @ApiPropertyOptional({ example: new Date() })
  declare createdAt?: Date;

  @ApiPropertyOptional()
  declare updatedAt?: Date;
}
