import { type TRoleEnum } from '@/database/database.enums';
import { Field, ID, ObjectType } from '@nestjs/graphql';

@ObjectType('GQLRoleModel')
export class GQLRoleModel {
  @Field(() => ID)
  id!: string;

  @Field(() => String, { nullable: true })
  name?: TRoleEnum | null;
}

@ObjectType('GQLNotificationRoleModel', {
  description: 'Role associated with a notification recipient.',
})
export class GQLNotificationRoleModel {
  @Field(() => String, { nullable: true })
  declare name: string | null;
}
