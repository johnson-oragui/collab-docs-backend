import {
  OrganisationMembershipStatusEnum,
  TOrganisationMembershipStatusEnum,
} from '@/database/database.enums';
import { GQLMembershipSuspensionHistories } from '@/org_membership_suspension_histories/graphql/model';
import { GQLOrganisationModel } from '@/organisations/grapgql/model';
import {
  GQLNotificationRoleModel,
  GQLRoleModel,
} from '@/roles/grapgql/role.model';
import {
  GQLNotificationUserModel,
  GQLUserModel,
} from '@/user/graphql/user.model';
import { Field, ID, ObjectType } from '@nestjs/graphql';

@ObjectType('GQLOrganisationMembershipModel')
export class GQLOrganisationMembershipModel {
  @Field(() => ID)
  id!: string;

  @Field(() => OrganisationMembershipStatusEnum, { nullable: true })
  status?: TOrganisationMembershipStatusEnum | null;

  @Field(() => Date, { nullable: true })
  suspendedTill?: Date | null;

  @Field(() => Date, { nullable: true })
  createdAt?: Date | null;

  @Field(() => GQLUserModel, { nullable: true })
  user?: GQLUserModel | null;

  @Field(() => GQLOrganisationModel, { nullable: true })
  organisation?: GQLOrganisationModel | null;

  @Field(() => [GQLMembershipSuspensionHistories], { nullable: true })
  suspensionHistories?: GQLMembershipSuspensionHistories[] | null;

  @Field(() => GQLRoleModel, { nullable: true })
  role?: GQLRoleModel | null;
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
