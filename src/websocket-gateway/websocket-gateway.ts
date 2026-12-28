import { INotificationDeliveryPayload } from '@/notification/notification.interface';
import { OrganisationMembershipEntity } from '@/organisation-memberships/organisation-memberships.entity';
import {
  Injectable,
  Logger,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
  WsException,
} from '@nestjs/websockets';
import { Server, Namespace } from 'socket.io';
import { Repository } from 'typeorm';
import {
  type ISubscribeMembershipRoomDto,
  NOTIFICATION_SOCKET_EVENT,
  type TAuthenticatedSocket,
} from './websocket-gateway.interface';
import { getMembershipRoomName } from './websocket-gateway.helpers';
import { OrganisationMembershipStatusEnum } from '@/database/database.enums';
import { UserSessionService } from '@/user_sessions/user-session.service';
import { CustomJwtService } from '@/jwt-service/jwt.service';
import parse from 'cookie';
import { ConfigService } from '@nestjs/config';

@Injectable()
@WebSocketGateway({
  namespace: '/notifications',
  cors: {
    origin: true,
    credentials: true,
  },
})
export class WebSocketNotificationsGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  private readonly logger = new Logger(WebSocketNotificationsGateway.name);

  @WebSocketServer()
  server?: Namespace;

  constructor(
    @Optional()
    @InjectRepository(OrganisationMembershipEntity)
    private readonly membershipRepo: Repository<OrganisationMembershipEntity>,
    private readonly userSessionService: UserSessionService,
    private readonly customJwtService: CustomJwtService,

    private readonly configService: ConfigService,
  ) {}

  afterInit(server: Server): void {
    server.use(async (client: TAuthenticatedSocket, next) => {
      try {
        const cookieHeader = client.handshake.headers.cookie;

        if (!cookieHeader) {
          throw new UnauthorizedException('Authentication cookie missing.');
        }

        const cookies = parse.parseCookie(cookieHeader);
        // console.log('WS cookies: ', JSON.stringify(cookies));
        const accessToken =
          cookies[this.configService.getOrThrow('AUTH_COOKIE_NAME')];

        if (!accessToken) {
          // console.log(1);
          throw new UnauthorizedException('Access token missing.');
        }

        const payload = this.customJwtService.verify(accessToken);

        if (!payload.id || !payload.sid || !payload.jti) {
          // console.log(2);
          throw new UnauthorizedException('Invalid authentication token.');
        }

        const isSessionActive = await this.userSessionService.isSessionActive(
          payload.sub!,
          payload.sid,
        );

        if (!isSessionActive) {
          // console.log(3);
          throw new UnauthorizedException('Session expired or revoked');
        }

        const membership = await this.membershipRepo.findOne({
          where: {
            user: { id: payload.sub },
            organisation: { id: payload.organisationId },
            status: OrganisationMembershipStatusEnum.ACTIVE,
            id: payload.organisationmembershipId,
          },
          relations: { user: true },
        });

        if (!membership) {
          // console.log(4);
          throw new UnauthorizedException();
        }

        client.data.member = membership;
        client.data.user = membership.user;
        client.data.payload = payload;

        this.logger.log(`Member ${membership.id} connected`);
        // console.log(5);
        next();
      } catch (error) {
        this.logger.warn(
          `Socket authentication failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
        );
        // console.log(6, ', error: ', JSON.stringify(error));

        next(new Error('Unauthorized'));
      }
    });
  }

  async handleConnection(client: TAuthenticatedSocket): Promise<void> {
    const membershipId = client.data?.member?.id;

    if (!membershipId) {
      this.logger.warn(`Disconnecting unauthenticated socket ${client.id}`);
      client.disconnect(true);
      return;
    }

    await client.join(getMembershipRoomName(membershipId));

    this.logger.debug(
      `Socket ${client.id} (membership=${membershipId}) joined 1 membership room(s)`,
    );
  }

  handleDisconnect(client: TAuthenticatedSocket): void {
    const membershipId = client?.data?.member?.id;
    this.logger.debug(
      `Socket ${client.id} (membership=${membershipId}) disconnected`,
    );
  }

  @SubscribeMessage('notifications:subscribe')
  async handleSubscribeMembership(
    @ConnectedSocket() client: TAuthenticatedSocket,
    @MessageBody() payload: ISubscribeMembershipRoomDto,
  ): Promise<{ subscribed: boolean; room: string }> {
    const membershipId = client?.data?.member?.id;
    if (!membershipId || membershipId !== payload.membershipId) {
      throw new WsException('membershipId is required');
    }

    const room = getMembershipRoomName(membershipId);
    await client.join(room);

    return { subscribed: true, room };
  }

  @SubscribeMessage('notifications:unsubscribe')
  async handleUnsubscribeMembership(
    @ConnectedSocket() client: TAuthenticatedSocket,
    @MessageBody() payload: ISubscribeMembershipRoomDto,
  ): Promise<{ unsubscribed: boolean; room: string }> {
    const membershipId = payload?.membershipId?.trim();
    if (!membershipId || membershipId !== payload.membershipId) {
      throw new WsException('membershipId is required');
    }

    const room = getMembershipRoomName(membershipId);
    await client.leave(room);

    return { unsubscribed: true, room };
  }

  async emitToMembership(
    recipientMembershipId: string,
    event: INotificationDeliveryPayload,
  ): Promise<void> {
    if (!recipientMembershipId) {
      throw new Error('recipientMembershipId is required for room emission');
    }

    if (!this.server) {
      throw new Error('Socket.IO server instance is not initialized');
    }

    const room = getMembershipRoomName(recipientMembershipId);

    const socketsInRoom = (this.server.adapter as any)?.rooms.get(room);

    this.logger.debug({
      namespace: (this.server as any).name,
      room,
      socketCount: socketsInRoom?.size ?? 0,
      socketIds: [...(socketsInRoom ?? [])],
    });

    const payload = {
      outboxId: event.outboxId,
      notificationId: event.notificationId,
      organisationId: event.organisationId ?? null,
      recipientMembershipId: event.recipientMembershipId,
      eventType: event.eventType,
      attempt: event.attempt,
    };
    this.server.to(room).emit(NOTIFICATION_SOCKET_EVENT, payload);
    this.logger.debug(
      `Emitting notification event=${NOTIFICATION_SOCKET_EVENT} to room=${room}`,
    );
    this.logger.debug(
      `Emitted to room ${room}. Payload: ${JSON.stringify(payload)}`,
    );
  }
}
