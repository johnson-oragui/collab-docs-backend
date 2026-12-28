import { NotificationOutboxEventTypeEnum } from '@/database/database.enums';
import { CustomJwtService } from '@/jwt-service/jwt.service';
import { NotificationDeliveryWorker } from '@/notification/notification-delivery-worker';
import { INotificationDeliveryPayload } from '@/notification/notification.interface';
import { OrganisationMembershipEntity } from '@/organisation-memberships/organisation-memberships.entity';
import { UserSessionService } from '@/user_sessions/user-session.service';
import { WebSocketNotificationsGateway } from '@/websocket-gateway/websocket-gateway';
import { getMembershipRoomName } from '@/websocket-gateway/websocket-gateway.helpers';
import {
  NOTIFICATION_SOCKET_EVENT,
  type TAuthenticatedSocket,
} from '@/websocket-gateway/websocket-gateway.interface';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { WsException } from '@nestjs/websockets';
import type { Namespace, Server } from 'socket.io';

type MiddlewareFn = (
  client: TAuthenticatedSocket,
  next: (err?: Error) => void,
) => void | Promise<void>;

describe('NotificationsGateway and NotificationDeliveryWorker (unit test)', () => {
  let gateway: WebSocketNotificationsGateway;
  let worker: NotificationDeliveryWorker;

  let membershipRepoMock: {
    findOne: jest.Mock;
  };
  let jwtServiceMock: {
    verify: jest.Mock;
  };
  let sessionServiceMock: {
    isSessionActive: jest.Mock;
  };
  let configServiceMock: {
    getOrThrow: jest.Mock;
  };

  let roomEmitMock: jest.Mock;
  let serverToMock: jest.Mock;
  let registeredMiddlewares: MiddlewareFn[];
  let mockServer: Server;

  const validPayload = {
    id: 'user-1',
    sub: 'user-1',
    sid: 'session-1',
    jti: 'jti-1',
    organisationId: 'org-a',
    organisationmembershipId: 'mem-org-a-1',
    organisationRole: 'ORG_ADMIN',
  };

  const activeMember = {
    id: 'mem-org-a-1',
    user: { id: 'user-1', email: 'member1@example.org' },
    organisation: { id: 'org-a' },
  };

  const createMockSocket = (overrides?: {
    id?: string;
    cookieHeader?: string;
    member?: typeof activeMember | undefined;
    user?: typeof activeMember.user | undefined;
    payload?: typeof validPayload | undefined;
  }) => ({
    id: overrides?.id ?? 'sock-1',
    data: {
      member: overrides?.member,
      user: overrides?.user,
      payload: overrides?.payload,
    },
    handshake: {
      headers: {
        ...(overrides?.cookieHeader ? { cookie: overrides.cookieHeader } : {}),
      },
      auth: {},
      query: {},
    },
    join: jest.fn().mockResolvedValue(undefined),
    leave: jest.fn().mockResolvedValue(undefined),
    disconnect: jest.fn(),
  });

  const runHandshakeMiddleware = async (
    client: ReturnType<typeof createMockSocket>,
  ): Promise<Error | undefined> => {
    for (const mw of registeredMiddlewares) {
      const err = await new Promise<Error | undefined>((resolve) => {
        Promise.resolve(
          mw(client as unknown as TAuthenticatedSocket, resolve),
        ).catch((e) => resolve(e instanceof Error ? e : new Error(String(e))));
      });
      if (err) return err;
    }
    return undefined;
  };

  beforeEach(async () => {
    registeredMiddlewares = [];

    membershipRepoMock = {
      findOne: jest.fn().mockResolvedValue(activeMember),
    };
    jwtServiceMock = {
      verify: jest.fn().mockReturnValue(validPayload),
    };
    sessionServiceMock = {
      isSessionActive: jest.fn().mockResolvedValue(true),
    };
    configServiceMock = {
      getOrThrow: jest.fn().mockReturnValue('collabdocs_access'),
    };

    roomEmitMock = jest.fn();
    serverToMock = jest.fn().mockReturnValue({ emit: roomEmitMock });

    const namespaceMock = {
      use: jest.fn((fn: MiddlewareFn) => {
        registeredMiddlewares.push(fn);
      }),
      to: serverToMock,
      adapter: { rooms: new Map<string, Set<string>>() },
    };

    mockServer = {
      use: jest.fn((fn: MiddlewareFn) => {
        registeredMiddlewares.push(fn);
      }),
      of: jest.fn().mockReturnValue(namespaceMock),
      to: serverToMock,
    } as unknown as Server;

    const moduleRef = await Test.createTestingModule({
      providers: [
        WebSocketNotificationsGateway,
        NotificationDeliveryWorker,
        {
          provide: getRepositoryToken(OrganisationMembershipEntity),
          useValue: membershipRepoMock,
        },
        { provide: CustomJwtService, useValue: jwtServiceMock },
        { provide: UserSessionService, useValue: sessionServiceMock },
        { provide: ConfigService, useValue: configServiceMock },
      ],
    }).compile();

    gateway = moduleRef.get(WebSocketNotificationsGateway);
    worker = moduleRef.get(NotificationDeliveryWorker);

    gateway.afterInit(mockServer);
    gateway.server = namespaceMock as unknown as Namespace;
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  describe('afterInit cookie middleware', () => {
    it('rejects handshake when cookie header is missing', async () => {
      const client = createMockSocket();

      const err = await runHandshakeMiddleware(client);

      expect(err).toBeInstanceOf(Error);
      expect(err?.message).toBe('Unauthorized');
      expect(jwtServiceMock.verify).not.toHaveBeenCalled();
    });

    it('rejects handshake when auth cookie is absent', async () => {
      const client = createMockSocket({ cookieHeader: 'other_cookie=abc' });

      const err = await runHandshakeMiddleware(client);

      expect(err?.message).toBe('Unauthorized');
      expect(jwtServiceMock.verify).not.toHaveBeenCalled();
    });

    it('rejects handshake when JWT verification fails', async () => {
      jwtServiceMock.verify.mockImplementationOnce(() => {
        throw new Error('jwt expired');
      });
      const client = createMockSocket({
        cookieHeader: 'collabdocs_access=expired-token',
      });

      const err = await runHandshakeMiddleware(client);

      expect(err?.message).toBe('Unauthorized');
      expect(sessionServiceMock.isSessionActive).not.toHaveBeenCalled();
    });

    it('rejects handshake when session is inactive or revoked', async () => {
      sessionServiceMock.isSessionActive.mockResolvedValueOnce(false);
      const client = createMockSocket({
        cookieHeader: 'collabdocs_access=valid-token',
      });

      const err = await runHandshakeMiddleware(client);

      expect(err?.message).toBe('Unauthorized');
      expect(membershipRepoMock.findOne).not.toHaveBeenCalled();
    });

    it('rejects handshake when active membership is not found', async () => {
      membershipRepoMock.findOne.mockResolvedValueOnce(null);
      const client = createMockSocket({
        cookieHeader: 'collabdocs_access=valid-token',
      });

      const err = await runHandshakeMiddleware(client);

      expect(err?.message).toBe('Unauthorized');
    });

    it('attaches member, user, and payload on valid cookie handshake', async () => {
      const client = createMockSocket({
        cookieHeader: 'foo=bar; collabdocs_access=valid-token',
      });

      const err = await runHandshakeMiddleware(client);

      expect(err).toBeUndefined();
      expect(jwtServiceMock.verify).toHaveBeenCalledWith('valid-token');
      expect(sessionServiceMock.isSessionActive).toHaveBeenCalledWith(
        'user-1',
        'session-1',
      );
      expect(client.data.member).toEqual(activeMember);
      expect(client.data.user).toEqual(activeMember.user);
      expect(client.data.payload).toEqual(validPayload);
    });
  });

  describe('connection and disconnect lifecycle', () => {
    it('disconnects unauthenticated sockets without joining any room', async () => {
      const client = createMockSocket({ member: undefined });

      await gateway.handleConnection(client as unknown as TAuthenticatedSocket);

      expect(client.disconnect).toHaveBeenCalledWith(true);
      expect(client.join).not.toHaveBeenCalled();
    });

    it('joins the authenticated member room on connect', async () => {
      const client = createMockSocket({ member: activeMember });

      await gateway.handleConnection(client as unknown as TAuthenticatedSocket);

      expect(client.disconnect).not.toHaveBeenCalled();
      expect(client.join).toHaveBeenCalledWith('membership:mem-org-a-1');
    });

    it('safely handles disconnect when client.data.member is undefined', () => {
      const client = createMockSocket({ member: undefined });

      expect(() =>
        gateway.handleDisconnect(client as unknown as TAuthenticatedSocket),
      ).not.toThrow();
    });
  });

  describe('room subscriptions', () => {
    it('allows subscribing to the authenticated member room', async () => {
      const client = createMockSocket({ member: activeMember });

      const result = await gateway.handleSubscribeMembership(
        client as unknown as TAuthenticatedSocket,
        { membershipId: 'mem-org-a-1' },
      );

      expect(result).toEqual({
        subscribed: true,
        room: 'membership:mem-org-a-1',
      });
      expect(client.join).toHaveBeenCalledWith('membership:mem-org-a-1');
    });

    it('rejects subscribing when client.data.member is missing', async () => {
      const client = createMockSocket({ member: undefined });

      await expect(
        gateway.handleSubscribeMembership(
          client as unknown as TAuthenticatedSocket,
          { membershipId: 'mem-org-a-1' },
        ),
      ).rejects.toThrow(WsException);

      expect(client.join).not.toHaveBeenCalled();
    });

    it('rejects subscribing to another member room', async () => {
      const client = createMockSocket({ member: activeMember });

      await expect(
        gateway.handleSubscribeMembership(
          client as unknown as TAuthenticatedSocket,
          { membershipId: 'mem-org-a-2' },
        ),
      ).rejects.toThrow(WsException);

      expect(client.join).not.toHaveBeenCalled();
    });

    it('allows unsubscribing from a valid membership room', async () => {
      const client = createMockSocket({ member: activeMember });

      const result = await gateway.handleUnsubscribeMembership(
        client as unknown as TAuthenticatedSocket,
        { membershipId: 'mem-org-a-1' },
      );

      expect(result).toEqual({
        unsubscribed: true,
        room: 'membership:mem-org-a-1',
      });
      expect(client.leave).toHaveBeenCalledWith('membership:mem-org-a-1');
    });
  });

  describe('emitToMembership and NotificationDeliveryWorker', () => {
    it('emits normalized delivery payload to the target room', async () => {
      const event: INotificationDeliveryPayload = {
        outboxId: 'outbox-1',
        notificationId: 'notif-1',
        organisationId: 'org-a',
        recipientMembershipId: 'mem-org-a-1',
        eventType:
          NotificationOutboxEventTypeEnum.NOTIFICATION_PUBLISHED ??
          ('NOTIFICATION_PUBLISHED' as never),
        attempt: 1,
      };

      await gateway.emitToMembership('mem-org-a-1', event);

      expect(serverToMock).toHaveBeenCalledWith(
        getMembershipRoomName('mem-org-a-1'),
      );
      expect(roomEmitMock).toHaveBeenCalledWith(NOTIFICATION_SOCKET_EVENT, {
        outboxId: 'outbox-1',
        notificationId: 'notif-1',
        organisationId: 'org-a',
        recipientMembershipId: 'mem-org-a-1',
        eventType: event.eventType,
        attempt: 1,
      });
    });

    it('throws when emitting before server is initialized', async () => {
      gateway.server = undefined;

      await expect(
        gateway.emitToMembership('mem-org-a-1', {
          outboxId: 'outbox-1',
          notificationId: 'notif-1',
          recipientMembershipId: 'mem-org-a-1',
          eventType:
            NotificationOutboxEventTypeEnum.NOTIFICATION_PUBLISHED ??
            ('NOTIFICATION_PUBLISHED' as never),
          attempt: 1,
        }),
      ).rejects.toThrow('Socket.IO server instance is not initialized');
    });

    it('forwards worker delivery events to gateway.emitToMembership', async () => {
      const emitSpy = jest
        .spyOn(gateway, 'emitToMembership')
        .mockResolvedValueOnce(undefined);

      const payload: INotificationDeliveryPayload = {
        outboxId: 'outbox-9',
        notificationId: 'notif-9',
        organisationId: 'org-a',
        recipientMembershipId: 'mem-org-a-1',
        eventType:
          NotificationOutboxEventTypeEnum.NOTIFICATION_PUBLISHED ??
          ('NOTIFICATION_PUBLISHED' as never),
        attempt: 1,
      };

      await worker.handleNotificationDelivery(payload);

      expect(emitSpy).toHaveBeenCalledTimes(1);
      expect(emitSpy).toHaveBeenCalledWith('mem-org-a-1', payload);
    });
  });
});
