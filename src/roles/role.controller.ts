import { RequirePermissions } from '@/commons/decorators/require-permissions.decorator';
import { CustomJwtAuthGuard } from '@/commons/guards/jwt.auth.guard';
import { PermissionGuard } from '@/commons/guards/permission.guard';
import { PermissionEnum } from '@/permissions/permission.registry';
import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCookieAuth,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { RoleService } from './role.service';
import { uuidv7 } from 'uuidv7';
import { RoleEnum } from '@/database/database.enums';
import { RoleQueryDto } from './dto/get-role.dto';
import { type Request as ExRequest } from 'express';

@ApiTags('ROLES -> PERMISSIONS')
@ApiBearerAuth('bearer')
@ApiCookieAuth('cookie')
@Controller('api/v1/roles-permissions')
@UseGuards(CustomJwtAuthGuard, PermissionGuard)
export class RoleController {
  constructor(private readonly roleService: RoleService) {}

  @Get()
  @ApiOkResponse({
    example: {
      data: {
        id: uuidv7(),
        name: RoleEnum.ORG_MEMBER,
        description: 'description',
        permissions: {
          document: {
            create: true,
            read: true,
            update: false,
            delete: false,
          },
          documentComment: {
            create: true,
            read: true,
          },
          organisation: {
            read: true,
          },
        },
      },
      message: '',
      success: true,
    },
  })
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionEnum.ROLE.READ)
  async getRolesWithPermissions(@Req() req: ExRequest) {
    return await this.roleService.getRolesWithPermissions(req);
  }

  @Get('single')
  @ApiOkResponse({
    example: {
      data: {
        id: uuidv7(),
        name: RoleEnum.ORG_MEMBER,
        description: 'description',
        permissions: {
          document: {
            create: true,
            read: true,
            update: false,
            delete: false,
          },
          documentComment: {
            create: true,
            read: true,
          },
          organisation: {
            read: true,
          },
        },
      },
      message: '',
      success: true,
    },
  })
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PermissionEnum.ROLE.READ)
  async getRoleWithPermissions(
    @Query() query: RoleQueryDto,
    @Req() req: ExRequest,
  ) {
    return await this.roleService.getRoleWithPermissions(query, req);
  }
}
