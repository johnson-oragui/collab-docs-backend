import { Field, ID, ObjectType } from '@nestjs/graphql';

@ObjectType('GQLNotificationRecipientsModel', {
  description: 'Drafted notification.',
})
export class GQLNotificationRecipientsModel {
  @Field(() => ID)
  declare id: string;

  @Field(() => ID, { nullable: false })
  declare membershipId: string;
}
