import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';

export class CreateDocumentCommentDto {
  @ApiProperty({
    example: 'Looks good—let us confirm the rollout window.',
    maxLength: 5000,
  })
  @IsString()
  @MinLength(1)
  @MaxLength(5000)
  declare content: string;
}

export class DocumentCommentResponseDto {
  @ApiProperty()
  declare id: string;

  @ApiProperty()
  declare documentId: string;

  @ApiProperty()
  declare authorMembershipId: string;

  @ApiProperty()
  declare content: string;

  @ApiPropertyOptional({ nullable: true })
  declare editedAt: Date | null;

  @ApiProperty()
  declare createdAt: Date;

  @ApiProperty()
  declare updatedAt: Date;
}
