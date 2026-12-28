import { UseGuards } from '@nestjs/common';
import { Args, Context, Query, Resolver } from '@nestjs/graphql';
import { type Request as ExRequest } from 'express';
import { GQLMembershipNotificationModel } from './organisation-notification.model';
import { OrganisationNotificationService } from '../organisation-notification.service';
import {
  GetNotificationsQueryInputDto,
  MembershipNotificationsResponseDto,
} from './dto/get-notifications-input.dto';
import { PermissionEnum } from '@/permissions/permission.registry';
import { RequirePermissions } from '@/commons/decorators/require-permissions.decorator';
import { CustomJwtAuthGuard } from '@/commons/guards/jwt.auth.guard';
import { PermissionGuard } from '@/commons/guards/permission.guard';
import { ApiCookieAuth } from '@nestjs/swagger';
import {
  DraftedNotificationsResponseDto,
  GetDraftedNotificationsQueryInputDto,
} from './dto/get-notification.drafts.dt';

@Resolver(() => GQLMembershipNotificationModel)
export class OrganisationNotificationsResolver {
  constructor(
    private readonly notificationsService: OrganisationNotificationService,
  ) {}

  @Query(() => MembershipNotificationsResponseDto, {
    name: 'getMembershipNotifications',
    description:
      'Retrieves published notifications and membership read state for a specific membership.',
  })
  @ApiCookieAuth('cookie')
  @RequirePermissions(PermissionEnum.NOTIFICATION.READ)
  @UseGuards(CustomJwtAuthGuard, PermissionGuard)
  async getMembershipNotifications(
    @Context('req') req: ExRequest,
    @Args('filter', {
      type: () => GetNotificationsQueryInputDto,
      nullable: true,
    })
    filter: GetNotificationsQueryInputDto,
  ): Promise<MembershipNotificationsResponseDto> {
    return await this.notificationsService.getMembershipNotifications(
      req,
      filter,
    );
  }

  @Query(() => DraftedNotificationsResponseDto, {
    name: 'getNotificationDrafts',
    description: 'Retrieves drafted notifications.',
  })
  @ApiCookieAuth('cookie')
  @RequirePermissions(PermissionEnum.NOTIFICATION.CREATE)
  @UseGuards(CustomJwtAuthGuard, PermissionGuard)
  async getNotificationDrafts(
    @Context('req') req: ExRequest,
    @Args('filter', {
      type: () => GetDraftedNotificationsQueryInputDto,
      nullable: true,
    })
    filter: GetDraftedNotificationsQueryInputDto,
  ): Promise<DraftedNotificationsResponseDto> {
    return await this.notificationsService.getNotificationDrafts(req, filter);
  }
}
