import { Injectable, Module, UnauthorizedException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { AddressInfo } from 'node:net';
import { io, Socket as ClientSocket } from 'socket.io-client';

import {
  NotificationOutboxEventTypeEnum,
  OrganisationMembershipStatusEnum,
} from '@/database/database.enums';
import { WebSocketNotificationsGateway } from '@/websocket-gateway/websocket-gateway';
import { OrganisationMembershipEntity } from '@/organisation-memberships/organisation-memberships.entity';
import { NOTIFICATION_SOCKET_EVENT } from '@/websocket-gateway/websocket-gateway.interface';
import { UserSessionModule } from '@/user_sessions/user-session.module';
import { CustomJwtModule } from '@/jwt-service/jwt.module';
import { ConfigService } from '@nestjs/config';
import { TestingDatabaseModule } from '@/test/fixtures/testing-database.module';
import { GmailSmtpService } from '@/gmail-smtp/gmail-smtp.service';
import { EmailProcessor } from '@/email/email.processor';
import { EmailOutboxDispatcherService } from '@/email/email-outbox-dispatcher.service';
import { NotificationOutboxDispatcherService } from '@/notification/notification-outbox-dispatcher.service';
import { DocumentTrashPurgeService } from '@/document/document-trash-purge.service';
import cookieParser from 'cookie-parser';
import { CustomJwtService } from '@/jwt-service/jwt.service';
import {
  IJWTSignPayloadRequest,
  StringValue,
  TDecodedUser,
} from '@/jwt-service/jwt.interface';
import jwt, { SignOptions } from 'jsonwebtoken';
import { UserSessionService } from '@/user_sessions/user-session.service';

const user1Payload = {
  id: 'user-1',
  sub: 'user-1',
  sid: 'session-1',
  jti: 'jti-1',
  organisationId: 'org-a',
  organisationmembershipId: 'mem-org-a-1',
  organisationRole: 'ORG_ADMIN',
} as TDecodedUser;

const user2Payload = {
  id: 'user-2',
  sub: 'user-2',
  sid: 'session-2',
  jti: 'jti-2',
  organisationId: 'org-a',
  organisationmembershipId: 'mem-org-a-2',
  organisationRole: 'ORG_ADMIN',
} as TDecodedUser;

const tokenPayloadMap: Record<string, TDecodedUser> = {
  'valid-token-user-1': user1Payload,
  'valid-token-user-2': user2Payload,
};

const defaultVerifyImpl = (token: string): TDecodedUser => {
  const payload = tokenPayloadMap[token];
  if (!payload) {
    throw new UnauthorizedException('Invalid or expired token');
  }
  return payload;
};

const customJwtServiceMock = {
  verify: jest.fn(defaultVerifyImpl),
};

const userSessionServiceMock = {
  isSessionActive: jest.fn().mockResolvedValue(true),
};

@Injectable()
export class CustomTestJwtService {
  secret: string;
  expiresIn: string;
  issuer: string;
  audience: string;

  magicLinkExp: string;
  constructor(private readonly configService: ConfigService) {
    this.secret = this.configService.get<string>('JWT_SECRET', 'ede');
    this.expiresIn = this.configService.get<string>('JWT_EXPIRY', '15m');
    this.issuer = this.configService.get<string>('JWT_ISSUER', 'collabocs');
    this.audience = this.configService.get<string>(
      'JWT_AUDIENCE',
      'collabdocs client',
    );
    this.magicLinkExp = this.configService.getOrThrow(
      'MAGIC_LINK_EXPIRY_MINUTES',
    );
  }

  sign(payload: IJWTSignPayloadRequest): string {
    const options: SignOptions = {
      expiresIn: this.expiresIn as StringValue,
      issuer: this.issuer,
      audience: this.audience,
      subject: payload.id,
    };

    const token = jwt.sign(
      { ...payload, type: 'access' },
      this.secret,
      options,
    );

    return token;
  }

  signMagicLinkToken(payload: {
    id: string;
    type: 'magic-link';
    jti: string;
    userAgent: string;
    tokenId: string;
  }): string {
    const options: SignOptions = {
      expiresIn: `${this.magicLinkExp}m` as StringValue,
      issuer: this.issuer,
      audience: this.audience,
      subject: payload.id,
    };

    const token = jwt.sign(payload, this.secret, options);

    return token;
  }

  verify(token: string): TDecodedUser {
    try {
      return {
        id: '',
        jti: '',
        organisationId: '',
        organisationmembershipId: '',
        organisationRole: 'ORG_ADMIN',
        sid: '',
      };
    } catch (e) {
      console.error(e);
      throw new UnauthorizedException('Invalid or expired token');
    }
  }

  decodeToken(token: string): jwt.JwtPayload {
    try {
      return jwt.decode(token) as jwt.JwtPayload;
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }
  }
}

/**
 * Simulates full token verification across both HTTP/WS guards and Socket.IO
 * handshake (`auth.token` or `Authorization` header).
 */
interface VerifiedPrincipal {
  userId: string;
  email: string;
  roles: string[];
}

const TOKEN_STORE: Record<string, VerifiedPrincipal> = {
  'valid-token-user-1': {
    userId: 'user-1',
    email: 'member1@example.org',
    roles: ['MEMBER'],
  },
  'valid-token-user-2': {
    userId: 'user-2',
    email: 'member2@example.org',
    roles: ['MEMBER'],
  },
};

describe('Notifications WebSocket Client-Server E2E (Full Auth)', () => {
  let app: any;
  let gateway: WebSocketNotificationsGateway;
  let baseUrl: string;

  const openSockets: ClientSocket[] = [];

  // const membershipRepoMock = {
  //   findOne: jest.fn(async ({ where }: any) => {
  //     if (
  //       where.user?.id === 'user-1' &&
  //       where.organisation?.id === 'org-a' &&
  //       where.id === 'mem-org-a-1' &&
  //       where.status === OrganisationMembershipStatusEnum.ACTIVE
  //     ) {
  //       return {
  //         id: 'mem-org-a-1',
  //         user: {
  //           id: 'user-1',
  //           email: 'member1@example.org',
  //         },
  //         organisation: {
  //           id: 'org-a',
  //         },
  //         status: OrganisationMembershipStatusEnum.ACTIVE,
  //       };
  //     }

  //     return null;
  //   }),
  // };
  const membershipRepoMock = {
    findOne: jest.fn(async ({ where }: any) => {
      if (where.status !== OrganisationMembershipStatusEnum.ACTIVE) {
        return null;
      }

      if (
        where.id === 'mem-org-a-1' &&
        where.user?.id === 'user-1' &&
        where.organisation?.id === 'org-a'
      ) {
        return {
          id: 'mem-org-a-1',
          user: { id: 'user-1', email: 'member1@example.org' },
          organisation: { id: 'org-a' },
          status: OrganisationMembershipStatusEnum.ACTIVE,
        };
      }

      if (
        where.id === 'mem-org-a-2' &&
        where.user?.id === 'user-2' &&
        where.organisation?.id === 'org-a'
      ) {
        return {
          id: 'mem-org-a-2',
          user: { id: 'user-2', email: 'member2@example.org' },
          organisation: { id: 'org-a' },
          status: OrganisationMembershipStatusEnum.ACTIVE,
        };
      }

      return null;
    }),
  };

  @Module({
    imports: [CustomJwtModule, UserSessionModule],
    providers: [
      {
        provide: getRepositoryToken(OrganisationMembershipEntity),
        useValue: membershipRepoMock,
      },
      WebSocketNotificationsGateway,
      ConfigService,

      {
        provide: CustomJwtService,
        useValue: customJwtServiceMock,
      },
      {
        provide: UserSessionService,
        useValue: userSessionServiceMock,
      },
    ],
  })
  class TestNotificationsWsModule {}

  const connectClient = (token?: string): Promise<ClientSocket> => {
    return new Promise((resolve, reject) => {
      const socket = io(`${baseUrl}/notifications`, {
        transports: ['websocket'],
        forceNew: true,
        reconnection: false,
        extraHeaders: token
          ? {
              Authorization: `Bearer ${token}`,
              Cookie: `${process.env.AUTH_COOKIE_NAME}=${token}`,
            }
          : undefined,
      });

      openSockets.push(socket);

      const timer = setTimeout(() => {
        reject(new Error('Timed out waiting for socket connection event'));
      }, 4_000);

      socket.on('connect', () => {
        clearTimeout(timer);
        resolve(socket);
      });

      socket.on('connect_error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });
  };

  const expectConnectionRejected = async (
    socket: ClientSocket,
    timeoutMs = 2_000,
  ): Promise<{ event: 'connect_error' | 'disconnect'; error?: Error }> => {
    openSockets.push(socket);

    return new Promise((resolve) => {
      const timer = setTimeout(
        () => resolve({ event: 'disconnect' }),
        timeoutMs,
      );

      socket.once('connect_error', (err) => {
        clearTimeout(timer);
        resolve({ event: 'connect_error', error: err });
      });

      socket.once('disconnect', () => {
        clearTimeout(timer);
        resolve({ event: 'disconnect' });
      });
    });
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [TestNotificationsWsModule, TestingDatabaseModule],
    })
      .overrideProvider(GmailSmtpService)
      .useValue({
        verifyConnection: jest.fn().mockResolvedValue(undefined),
        send: jest.fn().mockResolvedValue(undefined),
      })
      .overrideProvider(EmailProcessor)
      .useValue({
        process: jest.fn().mockResolvedValue(undefined),
        onCompleted: jest.fn().mockResolvedValue(undefined),
        onFailed: jest.fn().mockResolvedValue(undefined),
      })
      .overrideProvider(EmailOutboxDispatcherService)
      .useValue({
        dispatchPendingEmails: jest.fn().mockResolvedValue(undefined),
        dispatchBatch: jest.fn().mockResolvedValue(undefined),
      })
      .overrideProvider(NotificationOutboxDispatcherService)
      .useValue({
        handleDispatchCron: jest.fn().mockResolvedValue(undefined),
        dispatchPendingOutbox: jest.fn().mockResolvedValue(undefined),
        claimDueRecords: jest.fn().mockResolvedValue(undefined),
        processSingleOutboxRecord: jest.fn().mockResolvedValue(undefined),
        emitDeliveryEvent: jest.fn().mockResolvedValue(undefined),
        acquireLock: jest.fn().mockResolvedValue(undefined),
        releaseLock: jest.fn().mockResolvedValue(undefined),
      })
      .overrideProvider(DocumentTrashPurgeService)
      .useValue({
        handleExpiredTrashCron: jest.fn().mockResolvedValue(undefined),
        purgeExpiredTrash: jest.fn().mockResolvedValue(undefined),
        loadRetentionDaysByOrganisation: jest.fn().mockResolvedValue(undefined),
        normalizeRetentionDays: jest.fn().mockResolvedValue(undefined),
        isExpired: jest.fn().mockResolvedValue(undefined),
        purgeDocumentIfExpired: jest.fn().mockResolvedValue(undefined),
        acquireLock: jest.fn().mockResolvedValue(undefined),
        releaseLock: jest.fn().mockResolvedValue(undefined),
      })
      .compile();

    app = moduleRef.createNestApplication();
    const configService = app.get(ConfigService);

    app.enableCors({
      origin: configService.get('CORS_ORIGIN', '')?.split(','),
      methods: 'GET,POST,PATCH,PUT,DELETE',
      credentials: true,
      allowedHeaders: [
        'Accept',
        'Authorization',
        'Content-Type',
        'X-REFRESH-TOKEN',
      ],
      exposedHeaders: ['x-request-id', 'X-REFRESH-TOKEN', 'X-REQUEST-ID'],
    });
    app.use(cookieParser());
    await app.listen(0);

    const address = app.getHttpServer().address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
    gateway = moduleRef.get(WebSocketNotificationsGateway);
  });

  afterEach(async () => {
    while (openSockets.length > 0) {
      const sock = openSockets.pop();
      if (sock && sock.connected) {
        sock.disconnect();
      }
    }
    jest.clearAllMocks();
    customJwtServiceMock.verify.mockImplementation(defaultVerifyImpl);
  });

  afterAll(async () => {
    if (app) await app.close();
  });

  it('rejects or immediately disconnects a client without a valid auth token', async () => {
    const socket = io(`${baseUrl}/notifications`, {
      transports: ['websocket'],
      forceNew: true,
      reconnection: false,
      auth: { token: 'invalid-or-expired-token' },
      extraHeaders: {
        Authorization: `Bearer ${'invalid-or-expired-token'}`,
        Cookie: `${process.env.AUTH_COOKIE_NAME}=${'invalid-or-expired-token'}`,
      },
    });
    openSockets.push(socket);

    const outcome = await new Promise<'connect_error' | 'disconnect'>(
      (resolve) => {
        const timer = setTimeout(() => resolve('disconnect'), 2_000);
        socket.on('connect_error', () => {
          clearTimeout(timer);
          resolve('connect_error');
        });
        socket.on('disconnect', () => {
          clearTimeout(timer);
          resolve('disconnect');
        });
      },
    );

    expect(['connect_error', 'disconnect']).toContain(outcome);
    expect(socket.connected).toBe(false);
  });

  it('authenticates client, subscribes to authorized membership room, and receives emitted events', async () => {
    customJwtServiceMock.verify.mockImplementationOnce(() => ({
      ...user1Payload,
      organisationRole: 'ORG_ADMIN',
    }));
    const client = await connectClient('valid-token-user-1');

    const subAck = await new Promise<{
      subscribed: boolean;
      room: string;
    }>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error('Subscription acknowledgement timed out'));
      }, 2000);

      client.emit(
        'notifications:subscribe',
        { membershipId: 'mem-org-a-1' },
        (response: { subscribed?: boolean; room?: string }) => {
          clearTimeout(timer);

          resolve({
            subscribed: Boolean(response?.subscribed),
            room: response?.room ?? '',
          });
        },
      );
    });
    expect(subAck).toEqual({
      subscribed: true,
      room: 'membership:mem-org-a-1',
    });
    const receivedPromise = new Promise<Record<string, unknown>>((resolve) => {
      client.once(NOTIFICATION_SOCKET_EVENT, (payload) => {
        resolve(payload as Record<string, unknown>);
      });
    });

    await gateway.emitToMembership('mem-org-a-1', {
      outboxId: 'outbox-e2e-1',
      notificationId: 'notif-e2e-1',
      organisationId: 'org-a',
      recipientMembershipId: 'mem-org-a-1',
      eventType:
        NotificationOutboxEventTypeEnum.NOTIFICATION_PUBLISHED ??
        ('NOTIFICATION_PUBLISHED' as never),
      attempt: 1,
    });

    const payload = await receivedPromise;
    expect(payload).toEqual({
      outboxId: 'outbox-e2e-1',
      notificationId: 'notif-e2e-1',
      organisationId: 'org-a',
      recipientMembershipId: 'mem-org-a-1',
      eventType:
        NotificationOutboxEventTypeEnum.NOTIFICATION_PUBLISHED ??
        ('NOTIFICATION_PUBLISHED' as never),
      attempt: 1,
    });
  });

  it('prevents user-1 from subscribing to a membership room owned by user-2 and isolates events', async () => {
    customJwtServiceMock.verify.mockImplementation((token: string) => {
      if (token === 'valid-token-user-1') {
        return { ...user1Payload, organisationRole: 'ORG_ADMIN' };
      }
      if (token === 'valid-token-user-2') {
        return { ...user2Payload, organisationRole: 'ORG_ADMIN' };
      }
      throw new UnauthorizedException('Invalid or expired token');
    });

    const user1Socket = await connectClient('valid-token-user-1');
    const user2Socket = await connectClient('valid-token-user-2');

    const user2Received: unknown[] = [];
    user2Socket.on(NOTIFICATION_SOCKET_EVENT, (msg) => user2Received.push(msg));

    const user1Received: unknown[] = [];
    user1Socket.on(NOTIFICATION_SOCKET_EVENT, (msg) => user1Received.push(msg));

    const exceptionPromise = new Promise<unknown>((resolve) => {
      user1Socket.once('exception', (err) => resolve(err));
      setTimeout(() => resolve('timeout'), 1_500);
    });

    user1Socket.emit('notifications:subscribe', {
      membershipId: 'mem-org-a-2',
    });

    const exceptionResult = await exceptionPromise;
    expect(exceptionResult).not.toBe('timeout');

    await gateway.emitToMembership('mem-org-a-2', {
      outboxId: 'outbox-e2e-2',
      notificationId: 'notif-e2e-2',
      organisationId: 'org-a',
      recipientMembershipId: 'mem-org-a-2',
      eventType:
        NotificationOutboxEventTypeEnum.NOTIFICATION_PUBLISHED ??
        ('NOTIFICATION_PUBLISHED' as never),
      attempt: 1,
    });

    await new Promise((r) => setTimeout(r, 150));

    expect(user2Received).toHaveLength(1);
    expect(user1Received).toHaveLength(0);
  });

  it('rejects or disconnects a client presenting an expired JWT token', async () => {
    customJwtServiceMock.verify.mockImplementationOnce(() => {
      throw new UnauthorizedException('Token expired');
    });

    const socket = io(`${baseUrl}/notifications`, {
      transports: ['websocket'],
      forceNew: true,
      reconnection: false,
      auth: { token: 'expired-token-user-1' },
      extraHeaders: {
        Authorization: 'Bearer expired-token-user-1',
        Cookie: `${process.env.AUTH_COOKIE_NAME}=expired-token-user-1`,
      },
    });

    const result = await expectConnectionRejected(socket);

    expect(['connect_error', 'disconnect']).toContain(result.event);
    expect(socket.connected).toBe(false);
    expect(customJwtServiceMock.verify).toHaveBeenCalledWith(
      'expired-token-user-1',
    );
  });

  it('rejects or disconnects a client with missing auth cookies, headers, and handshake auth', async () => {
    const socket = io(`${baseUrl}/notifications`, {
      transports: ['websocket'],
      forceNew: true,
      reconnection: false,
      // Intentionally omit auth and extraHeaders
    });

    const result = await expectConnectionRejected(socket);

    expect(['connect_error', 'disconnect']).toContain(result.event);
    expect(socket.connected).toBe(false);
    expect(customJwtServiceMock.verify).not.toHaveBeenCalled();
  });

  it('rejects or disconnects a client with a malformed Authorization header and no cookie', async () => {
    const socket = io(`${baseUrl}/notifications`, {
      transports: ['websocket'],
      forceNew: true,
      reconnection: false,
      extraHeaders: {
        Authorization: 'InvalidScheme some-token',
      },
    });

    const result = await expectConnectionRejected(socket);

    expect(['connect_error', 'disconnect']).toContain(result.event);
    expect(socket.connected).toBe(false);
    expect(customJwtServiceMock.verify).not.toHaveBeenCalled();
  });
});
