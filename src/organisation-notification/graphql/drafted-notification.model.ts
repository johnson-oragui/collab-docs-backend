import {
  NotificationTypeEnum,
  TNotificationTypeEnum,
} from '@/database/database.enums';
import { GQLNotificationRecipientModel } from '@/notification-recipients/graphql/model';
import { Field, ID, ObjectType } from '@nestjs/graphql';

@ObjectType('GQLNotificationDraftModel', {
  description: 'Drafted notification.',
})
export class GQLNotificationDraftModel {
  @Field(() => ID)
  declare id: string;

  @Field(() => String, { nullable: true })
  declare title: string | null;

  @Field(() => String, { nullable: true })
  declare message: string | null;

  @Field(() => String, { nullable: true })
  declare createdAt: string | null;

  @Field(() => String, { nullable: true })
  declare draftExpiresAt: string | null;

  @Field(() => NotificationTypeEnum, { nullable: true })
  declare type: TNotificationTypeEnum | null;

  @Field(() => [GQLNotificationRecipientModel], { nullable: true })
  recipients?: GQLNotificationRecipientModel[] | null;
}
