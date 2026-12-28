import {
  NotificationTypeEnum,
  TNotificationTypeEnum,
} from '@/database/database.enums';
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

@ObjectType('GQLNotificationRecipientModel', {
  description: 'Notification Recipient.',
})
export class GQLNotificationRecipientModel {
  @Field(() => GQLNotificationMembershipModel, { nullable: true })
  declare membership?: GQLNotificationMembershipModel | null;
}

@ObjectType('GQLNotificationMembershipModel', {
  description:
    'Organisation membership associated with a notification recipient.',
})
export class GQLNotificationMembershipModel {
  @Field(() => ID)
  declare id: string;

  @Field(() => GQLNotificationUserModel, { nullable: true })
  declare user?: GQLNotificationUserModel | null;

  @Field(() => GQLNotificationRoleModel, { nullable: true })
  declare role?: GQLNotificationRoleModel | null;
}

@ObjectType('GQLNotificationUserModel', {
  description: 'User associated with a notification recipient.',
})
export class GQLNotificationUserModel {
  @Field(() => ID)
  @Field(() => String, { nullable: true })
  declare firstName: string | null;

  @Field(() => String, { nullable: true })
  declare lastName: string | null;

  @Field(() => String, { nullable: true })
  declare email: string | null;
}

@ObjectType('GQLNotificationRoleModel', {
  description: 'Role associated with a notification recipient.',
})
export class GQLNotificationRoleModel {
  @Field(() => String, { nullable: true })
  declare name: string | null;
}
