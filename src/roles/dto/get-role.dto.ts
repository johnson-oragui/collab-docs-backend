import { RoleEnum } from '@/database/database.enums';
import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsOptional,
  IsUUID,
  Validate,
  ValidationArguments,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import { uuidv7 } from 'uuidv7';

@ValidatorConstraint({ name: 'ParseRoleName', async: false })
export class ParseRoleNameConstraint implements ValidatorConstraintInterface {
  validate(_: any, args: ValidationArguments) {
    const dto = args.object as RoleQueryDto;

    console.log('dto.role: ', dto.role);

    if (dto.role?.startsWith('ORG_ADMIN')) {
      args.object['role'] = 'ORG_ADMIN';
    } else if (dto.role?.startsWith('ORG_SUB_ADMIN')) {
      args.object['role'] = 'ORG_SUB_ADMIN';
    } else if (dto.role?.startsWith('ORG_MEMBER')) {
      args.object['role'] = 'ORG_MEMBER';
    } else if (!dto.role) {
      return true;
    } else {
      return false;
    }
    return true;
  }

  defaultMessage(_: ValidationArguments) {
    return `role must be one of "ORG_ADMIN", "ORG_SUB_ADMIN", "ORG_MEMBER"`;
  }
}

export class RoleQueryDto {
  @ApiPropertyOptional({
    example: uuidv7(),
  })
  @IsOptional()
  @IsUUID('7')
  roleId?: string;

  @ApiPropertyOptional({
    example: RoleEnum.ORG_MEMBER,
  })
  @IsOptional()
  @Validate(ParseRoleNameConstraint)
  role?: string;
}
