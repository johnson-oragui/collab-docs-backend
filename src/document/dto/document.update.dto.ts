import {
  DocumentAccessLevelEnum,
  type TDocumentAccessLevelEnum,
} from '@/database/database.enums';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';

export class UpdateDocumentDto {
  @ApiPropertyOptional({ example: 'Updated Roadmap Title', maxLength: 255 })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  declare title?: string;

  @ApiPropertyOptional({ example: 'Revised content body', nullable: true })
  @IsOptional()
  @IsString()
  declare content?: string | null;
}

export class UpsertDocumentPermissionDto {
  @ApiProperty({ example: '33333333-3333-4333-8333-333333333333' })
  @IsUUID()
  declare membershipId: string;

  @ApiProperty({
    enum: DocumentAccessLevelEnum,
    example: DocumentAccessLevelEnum.EDITOR,
  })
  @IsEnum(DocumentAccessLevelEnum)
  declare accessLevel: TDocumentAccessLevelEnum;
}
