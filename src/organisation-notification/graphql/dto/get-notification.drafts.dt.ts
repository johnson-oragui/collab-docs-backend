import { Field, InputType, Int, ObjectType } from '@nestjs/graphql';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, Max, Min } from 'class-validator';
import {
  NotificationTypeEnum,
  type TNotificationTypeEnum,
} from '@/database/database.enums';
import { GQLMembershipNotificationModel } from '../organisation-notification.model';
import { createGqlResponseLoader } from '@/commons/util/createGQLResponseLoader';
import { GQLNotificationDraftModel } from '../drafted-notification.model';

@InputType({
  description:
    'Filters and pagination options for querying organisation membership notifications.',
})
export class GetDraftedNotificationsQueryInputDto {
  @Field(() => Int, {
    nullable: true,
    defaultValue: 1,
    description: 'Page number (1-indexed).',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @Field(() => Int, {
    nullable: true,
    defaultValue: 20,
    description: 'Number of records per page (max 100).',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 20;

  @Field(() => NotificationTypeEnum, {
    nullable: true,
    description: 'Optional filter by notification type.',
  })
  @IsOptional()
  @IsEnum(NotificationTypeEnum)
  type?: TNotificationTypeEnum;
}

@ObjectType('GQLNotificationsDraftsPaginatedResponse')
export class DraftedNotificationsResponseDto extends createGqlResponseLoader(
  GQLNotificationDraftModel,
  undefined,
  { isArray: true, nullableData: false },
) {}

export type DraftedNotificationsResponseDtoType = InstanceType<
  typeof DraftedNotificationsResponseDto
>;
