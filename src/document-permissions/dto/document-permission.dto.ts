import {
  DocumentAccessLevelEnum,
  type TDocumentAccessLevelEnum,
} from '@/database/database.enums';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { uuidv7 } from 'uuidv7';

export class DocumentPermissionResponseDto {
  @ApiProperty({ example: uuidv7() })
  declare id: string;

  @ApiProperty({ example: uuidv7() })
  declare documentId: string;

  @ApiProperty({ example: uuidv7() })
  declare organisationMembershipId: string;

  @ApiProperty({
    enum: DocumentAccessLevelEnum,
    example: DocumentAccessLevelEnum.EDITOR,
  })
  declare accessLevel: TDocumentAccessLevelEnum;

  @ApiPropertyOptional({ nullable: true, example: uuidv7() })
  declare grantedByMembershipId: string | null;
}
