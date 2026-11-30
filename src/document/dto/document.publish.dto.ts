import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';

export class PublishDocumentDto {
  @ApiPropertyOptional({
    example: '55555555-5555-7555-8555-555555555555',
    nullable: true,
    description:
      'Role scope ID to apply when publishing from PRIVATE to ACTIVE',
  })
  @IsOptional()
  @IsUUID()
  declare roleId?: string | null;
}
