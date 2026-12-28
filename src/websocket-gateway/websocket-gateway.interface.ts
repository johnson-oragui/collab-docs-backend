import { TDecodedUser } from '@/jwt-service/jwt.interface';
import { OrganisationMembershipEntity } from '@/organisation-memberships/organisation-memberships.entity';
import { UserEntity } from '@/user/user.entity';
import { Socket } from 'socket.io';

export const NOTIFICATION_SOCKET_EVENT = 'notification:delivery';

export interface ISubscribeMembershipRoomDto {
  membershipId?: string;
}

export type TAuthenticatedSocket = Socket & {
  data: {
    user?: UserEntity;
    member?: OrganisationMembershipEntity;
    payload: TDecodedUser;
  };
};
