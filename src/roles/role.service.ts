import { HttpException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { RoleEntity } from './roles.entity';
import { Repository } from 'typeorm';
import { handleServiceMethodError } from '@/commons/util/errorHandler';
import { ApiResponseDto } from '@/commons/dtos/api-response.dto';
import { groupPermissionsToNested } from '@/commons/util/groupPermissionsToNested';
import { RoleEnum, TRoleEnum } from '@/database/database.enums';
import { RoleQueryDto } from './dto/get-role.dto';
import { type Request as ExRequest } from 'express';

@Injectable()
export class RoleService {
  constructor(
    @InjectRepository(RoleEntity)
    private readonly roleRepository: Repository<RoleEntity>,
  ) {}

  async getRoleWithPermissions(
    query: RoleQueryDto,
    request: ExRequest,
  ): Promise<
    ApiResponseDto<
      {
        id: string;
        name: TRoleEnum;
        description: string;
        permissions: Record<string, Record<string, boolean>>;
      }[]
    >
  > {
    const role =
      request.decodedUser?.organisationRole ?? request.membership?.role?.name;
    try {
      if (!query.role && !query.roleId) {
        throw new HttpException(
          { message: 'must provide either role or roleId' },
          400,
        );
      }
      const roleWithPermissions = await this.roleRepository.findOne({
        where: {
          ...(query.roleId
            ? { id: query.roleId }
            : query.role
              ? { name: query.role as TRoleEnum }
              : {}),
          isDeleted: false,
          permissions: { isDeleted: false },
        },
        relations: { permissions: true },
      });
      if (!roleWithPermissions)
        throw new HttpException({ message: 'Role was not found' }, 404);

      const { permissions, ...restOfRole } = roleWithPermissions ?? {};
      const data = [
        {
          id: restOfRole.id,
          name: restOfRole.name,
          description: restOfRole.description,
          permissions: groupPermissionsToNested(
            role === RoleEnum.APP_SUPER_ADMIN
              ? permissions
              : permissions.filter((p) => !p.name.startsWith('platform')),
          ),
        },
      ];
      return new ApiResponseDto<
        {
          id: string;
          name: TRoleEnum;
          description: string;
          permissions: Record<string, Record<string, boolean>>;
        }[]
      >({
        data,
        message: 'Role with Permissions retrieved succesfully',
        success: true,
      });
    } catch (error) {
      return handleServiceMethodError(
        error,
        'Could not retrieve Role with Permissions',
      );
    }
  }

  async getRolesWithPermissions(request: ExRequest): Promise<
    ApiResponseDto<
      {
        id: string;
        name: TRoleEnum;
        description: string;
        permissions: Record<string, Record<string, boolean>>;
      }[]
    >
  > {
    const organisationRole =
      request.decodedUser?.organisationRole ?? request.membership?.role?.name;
    try {
      const roles = await this.roleRepository.find({
        where: { isDeleted: false },
        relations: { permissions: true },
      });

      const rolesWithPermissions = roles.map((role) => {
        const { permissions, ...restOfRole } = role;
        return {
          id: restOfRole.id,
          name: restOfRole.name,
          description: restOfRole.description,
          permissions: groupPermissionsToNested(
            organisationRole === RoleEnum.APP_SUPER_ADMIN
              ? permissions
              : permissions.filter((p) => !p.name.startsWith('platform')),
          ),
        };
      });
      return new ApiResponseDto<
        {
          id: string;
          name: TRoleEnum;
          description: string;
          permissions: Record<string, Record<string, boolean>>;
        }[]
      >({
        data: rolesWithPermissions,
        message: 'Role with Permissions retrieved succesfully',
        success: true,
      });
    } catch (error) {
      return handleServiceMethodError(
        error,
        'Could not retrieve Roles with Permissions',
      );
    }
  }
}
