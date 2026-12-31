import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsOptional, ValidateNested } from 'class-validator';

export class DocumentPermissionsDto {
  @IsOptional()
  @IsBoolean()
  create?: boolean;

  @IsOptional()
  @IsBoolean()
  read?: boolean;

  @IsOptional()
  @IsBoolean()
  update?: boolean;

  @IsOptional()
  @IsBoolean()
  delete?: boolean;

  @IsOptional()
  @IsBoolean()
  archive?: boolean;

  @IsOptional()
  @IsBoolean()
  restore?: boolean;
}

export class DocumentCommentPermissionsDto {
  @IsOptional()
  @IsBoolean()
  create?: boolean;

  @IsOptional()
  @IsBoolean()
  read?: boolean;

  @IsOptional()
  @IsBoolean()
  update?: boolean;

  @IsOptional()
  @IsBoolean()
  delete?: boolean;
}

export class DocumentInvitationPermissionsDto {
  @IsOptional()
  @IsBoolean()
  create?: boolean;

  @IsOptional()
  @IsBoolean()
  read?: boolean;

  @IsOptional()
  @IsBoolean()
  update?: boolean;

  @IsOptional()
  @IsBoolean()
  delete?: boolean;
}

export class ExternalDocumentInvitationPermissionsDto {
  @IsOptional()
  @IsBoolean()
  create?: boolean;

  @IsOptional()
  @IsBoolean()
  read?: boolean;

  @IsOptional()
  @IsBoolean()
  update?: boolean;

  @IsOptional()
  @IsBoolean()
  delete?: boolean;
}

export class OrganisationPermissionsDto {
  @IsOptional()
  @IsBoolean()
  create?: boolean;

  @IsOptional()
  @IsBoolean()
  read?: boolean;

  @IsOptional()
  @IsBoolean()
  update?: boolean;

  @IsOptional()
  @IsBoolean()
  delete?: boolean;
}

export class OrganisationInvitationPermissionsDto {
  @IsOptional()
  @IsBoolean()
  create?: boolean;

  @IsOptional()
  @IsBoolean()
  read?: boolean;

  @IsOptional()
  @IsBoolean()
  update?: boolean;

  @IsOptional()
  @IsBoolean()
  delete?: boolean;
}

export class OrganisationMembershipPermissionsDto {
  @IsOptional()
  @IsBoolean()
  create?: boolean;

  @IsOptional()
  @IsBoolean()
  read?: boolean;

  @IsOptional()
  @IsBoolean()
  update?: boolean;

  @IsOptional()
  @IsBoolean()
  delete?: boolean;
}

export class OrganisationChatPermissionsDto {
  @IsOptional()
  @IsBoolean()
  create?: boolean;

  @IsOptional()
  @IsBoolean()
  read?: boolean;

  @IsOptional()
  @IsBoolean()
  update?: boolean;

  @IsOptional()
  @IsBoolean()
  delete?: boolean;
}

export class PlatformMemberPermissionsDto {
  @IsOptional()
  @IsBoolean()
  create?: boolean;

  @IsOptional()
  @IsBoolean()
  read?: boolean;

  @IsOptional()
  @IsBoolean()
  update?: boolean;

  @IsOptional()
  @IsBoolean()
  delete?: boolean;
}

export class MemberOrganisationPermissionsDto {
  @IsOptional()
  @IsBoolean()
  create?: boolean;

  @IsOptional()
  @IsBoolean()
  read?: boolean;

  @IsOptional()
  @IsBoolean()
  update?: boolean;

  @IsOptional()
  @IsBoolean()
  delete?: boolean;
}

export class AdminPermissionsDto {
  @IsOptional()
  @IsBoolean()
  create?: boolean;

  @IsOptional()
  @IsBoolean()
  read?: boolean;

  @IsOptional()
  @IsBoolean()
  update?: boolean;

  @IsOptional()
  @IsBoolean()
  delete?: boolean;
}

export class MemberPermissionsDto {
  @IsOptional()
  @IsBoolean()
  create?: boolean;

  @IsOptional()
  @IsBoolean()
  read?: boolean;

  @IsOptional()
  @IsBoolean()
  update?: boolean;

  @IsOptional()
  @IsBoolean()
  delete?: boolean;
}

export class RolePermissionsDto {
  @IsOptional()
  @IsBoolean()
  create?: boolean;

  @IsOptional()
  @IsBoolean()
  read?: boolean;

  @IsOptional()
  @IsBoolean()
  update?: boolean;

  @IsOptional()
  @IsBoolean()
  delete?: boolean;
}

export class AuditPermissionsDto {
  @IsOptional()
  @IsBoolean()
  read?: boolean;
}

export class OrganisationOwnershipHistoryDto {
  @IsOptional()
  @IsBoolean()
  @ApiProperty({ example: true, required: false })
  read?: boolean;
}

export class OrganisationOwnershipTransferDto {
  @IsOptional()
  @IsBoolean()
  @ApiProperty({ example: true, required: false })
  create?: boolean;

  @IsOptional()
  @IsBoolean()
  @ApiProperty({ example: true, required: false })
  read?: boolean;
}

export class OrganisationMembershipPermissionDto {
  @IsOptional()
  @IsBoolean()
  @ApiProperty({ example: true, required: false })
  create?: boolean;

  @IsOptional()
  @IsBoolean()
  @ApiProperty({ example: true, required: false })
  read?: boolean;

  @ApiProperty({ example: true, required: false })
  @IsOptional()
  @IsBoolean()
  update?: boolean;

  @ApiProperty({ example: true, required: false })
  @IsOptional()
  @IsBoolean()
  delete?: boolean;
}

export class OrganisationMembershipRoleDto {
  @IsOptional()
  @IsBoolean()
  create?: boolean;

  @IsOptional()
  @IsBoolean()
  @ApiProperty({ example: true, required: false })
  read?: boolean;

  @IsOptional()
  @IsBoolean()
  update?: boolean;

  @IsOptional()
  @IsBoolean()
  delete?: boolean;
}

export class NotificationDto {
  @ApiProperty({ required: false, example: true })
  @IsOptional()
  @IsBoolean()
  create?: boolean;

  @IsOptional()
  @IsBoolean()
  @ApiProperty({ readOnly: true, example: true, default: true })
  read: boolean = true;

  @ApiProperty({ required: false, example: true })
  @IsOptional()
  @IsBoolean()
  update?: boolean;

  @ApiProperty({ required: false, example: true })
  @IsOptional()
  @IsBoolean()
  delete?: boolean;

  @ApiProperty({ required: false, example: true })
  @IsOptional()
  @IsBoolean()
  publish?: boolean;
}

export class InvitePermissionsDto {
  @IsOptional()
  @ValidateNested()
  @Type(() => DocumentPermissionsDto)
  document?: DocumentPermissionsDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => DocumentCommentPermissionsDto)
  documentComment?: DocumentCommentPermissionsDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => DocumentInvitationPermissionsDto)
  documentInvitation?: DocumentInvitationPermissionsDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => ExternalDocumentInvitationPermissionsDto)
  externalDocumentInvitation?: ExternalDocumentInvitationPermissionsDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => OrganisationPermissionsDto)
  organisation?: OrganisationPermissionsDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => OrganisationInvitationPermissionsDto)
  organisationInvitation?: OrganisationInvitationPermissionsDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => OrganisationMembershipPermissionsDto)
  organisationMembership?: OrganisationMembershipPermissionsDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => OrganisationChatPermissionsDto)
  organisationChat?: OrganisationChatPermissionsDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => PlatformMemberPermissionsDto)
  platformMember?: PlatformMemberPermissionsDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => MemberOrganisationPermissionsDto)
  memberOrganisation?: MemberOrganisationPermissionsDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => AdminPermissionsDto)
  admin?: AdminPermissionsDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => MemberPermissionsDto)
  member?: MemberPermissionsDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => RolePermissionsDto)
  role?: RolePermissionsDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => AuditPermissionsDto)
  audit?: AuditPermissionsDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => OrganisationOwnershipHistoryDto)
  organisationOwnershipHistory?: OrganisationOwnershipHistoryDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => OrganisationOwnershipTransferDto)
  organisationOwnershipTransfer?: OrganisationOwnershipTransferDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => OrganisationMembershipPermissionDto)
  organisationMembershipPermission?: OrganisationMembershipPermissionDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => OrganisationMembershipRoleDto)
  organisationMembershipRole?: OrganisationMembershipRoleDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => NotificationDto)
  notification?: NotificationDto;
}
