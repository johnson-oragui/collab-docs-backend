import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateDocumentDto {
  @ApiProperty({ example: 'Q4 Engineering Roadmap', maxLength: 255 })
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  declare title: string;

  @ApiPropertyOptional({
    example: 'Initial draft and milestones',
    nullable: true,
  })
  @IsOptional()
  @IsString()
  declare content?: string | null;

  @ApiPropertyOptional({
    example: '55555555-5555-7555-8555-555555555555',
    nullable: true,
    description: 'Optional role scope ID restricting eligible memberships',
  })
  @IsOptional()
  @IsUUID()
  declare roleId?: string | null;
}
