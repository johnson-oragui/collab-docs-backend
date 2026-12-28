import { GQLNotificationMembershipModel } from '@/organisation-memberships/graphql/organisation-memberships.model';
import { Field, ID, ObjectType } from '@nestjs/graphql';

@ObjectType('GQLNotificationRecipientModel', {
  description: 'Notification Recipient.',
})
export class GQLNotificationRecipientModel {
  @Field(() => GQLNotificationMembershipModel, { nullable: true })
  declare membership?: GQLNotificationMembershipModel | null;
}
