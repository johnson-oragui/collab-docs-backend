import { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { UserSessionTokenStatusEnum } from '@/database/database.enums';
import { UserSessionTokenEntity } from '@/user-session-token/user-session-token.entity';
import { UserEntity } from '@/user/user.entity';
import { UserSessionEntity } from '@/user_sessions/user-session.entity';
import { CustomJwtService } from '@/jwt-service/jwt.service';
import { createHttpClient } from '@/test/fixtures/helpers/http-request';
import { createE2eApp } from '@/test/fixtures/create-e2e-app';
import { generateRandomIPv4 } from '@/commons/util/generateRandomIPv4';
import { randomBytes, randomUUID } from 'crypto';
import { EmailVerificationService } from '@/email-verification/email-verification.service';

function extractAccessToken(
  body: Record<string, unknown>,
  setCookieHeaders: string[] = [],
  cookieName = process.env.AUTH_COOKIE_NAME,
): string {
  const data = (body?.data ?? body) as Record<string, unknown>;
  const fromBody = data?.accessToken as string;

  if (fromBody) {
    return fromBody;
  }

  const cookieMatch = setCookieHeaders
    .map((header) => header.split(';')[0])
    .find((pair) => pair.startsWith(`${cookieName}=`));

  if (cookieMatch) {
    return cookieMatch.slice(`${cookieName}=`.length);
  }

  throw new Error(
    'Could not find access token in login response or Set-Cookie',
  );
}

describe('Logout Full (e2e)', () => {
  let app: INestApplication;
  let http: ReturnType<typeof createHttpClient>;
  let dataSource: DataSource;
  let customJwtService: CustomJwtService;
  let rawToken: string;
  let getregistrationTokenSpy: jest.SpyInstance<any, unknown[], any>;
  let emailVerificationService: EmailVerificationService;
  const createdEmails: string[] = [];

  const cookieName = process.env.AUTH_COOKIE_NAME;
  const registerPath = '/api/v1/auth/register';
  const loginPath = '/api/v1/auth/login';
  const logoutPath = '/api/v1/auth/logout';

  beforeAll(async () => {
    app = await createE2eApp();

    http = createHttpClient(app);

    customJwtService = app.get(CustomJwtService);

    dataSource = app.get(DataSource);
    emailVerificationService = app.get(EmailVerificationService);
  });

  afterEach(async () => {
    for (const email of createdEmails.splice(0, createdEmails.length)) {
      const userRepo = dataSource.getRepository(UserEntity);
      const user = await userRepo.findOne({ where: { email } as never });
      if (user) {
        await dataSource
          .createQueryBuilder()
          .delete()
          .from(UserSessionTokenEntity)
          .where(
            'session_id IN (SELECT id FROM user_sessions WHERE user_id = :userId)',
            {
              userId: user.id,
            },
          )
          .execute()
          .catch(() => undefined);

        await dataSource
          .createQueryBuilder()
          .delete()
          .from(UserSessionEntity)
          .where('user_id = :userId', { userId: user.id })
          .execute()
          .catch(() => undefined);

        await userRepo.delete({ id: user.id }).catch(() => undefined);
      }
    }
  });
  const createRegistrationPayload = () => {
    const uniqueId = randomUUID().replace(/-/g, '');

    return {
      email: `lockout-user-${uniqueId}@example.com`,
      password: 'StrongPassword123#',
      confirmPassword: 'StrongPassword123#',
      acceptTerms: true,
      firstname: 'Johnson',
      lastname: 'Dennis',
      organisationName: `Lockout Technologies ${uniqueId}`,
      organisationDescription: 'Login lockout E2E test organisation.',
      organisationEmail: `lockout-organisation-${uniqueId}@example.com`,
      userIP: generateRandomIPv4(),
    };
  };

  afterAll(async () => {
    await app.close();
  });

  async function registerAndLogin(overrides?: {
    email?: string;
    password?: string;
    firstName?: string;
    lastName?: string;
  }) {
    rawToken = randomBytes(32).toString('base64url');
    getregistrationTokenSpy = jest
      .spyOn(emailVerificationService as any, 'getToken')
      .mockReturnValue(rawToken);
    const regPayload = {
      ...createRegistrationPayload(),
      ...(overrides?.email && { email: overrides.email }),
      ...(overrides?.password && { password: overrides.password }),
      ...(overrides?.firstName && { firstName: overrides.firstName }),
      ...(overrides?.lastName && { lastName: overrides.lastName }),
    };
    createdEmails.push(regPayload.email);

    await http
      .post(registerPath)
      .send({
        ...regPayload,
      })
      .expect((res) => {
        expect([200, 201]).toContain(res.status);
      });
    const response = await http
      .post('auth/verify-email')
      .send({
        token: rawToken,
      })
      .expect(201);

    const loginRes = await http
      .post(loginPath)
      .send({ email: regPayload.email, password: regPayload.password })
      .expect((res) => {
        expect([200, 201]).toContain(res.status);
      });

    const rawCookies = loginRes.headers['set-cookie'];
    const cookies = Array.isArray(rawCookies)
      ? rawCookies
      : rawCookies
        ? [rawCookies]
        : [];

    const accessToken = extractAccessToken(
      loginRes.body as Record<string, unknown>,
      cookies,
      cookieName,
    );
    const claims = customJwtService.verify(accessToken);
    const data = ((loginRes.body as Record<string, unknown>)?.data ??
      loginRes.body) as Record<string, unknown>;

    return {
      ...regPayload,
      email: regPayload.email,
      password: regPayload.password,
      userId: String(claims.sub ?? ''),
      accessToken,
      refreshToken: loginRes.header['x-refresh-token'],
      sessionId: claims.sid,
      cookies,
    };
  }

  it('registers a user, logs in for a token, logs out with Bearer token, and marks session + tokens revoked', async () => {
    const auth = await registerAndLogin();
    expect(auth.accessToken).toBeTruthy();
    expect(auth.userId).toBeTruthy();

    const logoutRes = await http
      .delete(logoutPath)
      .set('Authorization', `Bearer ${auth.accessToken}`)
      .expect(200);

    expect(logoutRes.body).toMatchObject({
      success: true,
      message: 'Logout successful.',
      data: { logout: 'success' },
    });

    const sessionRepo = dataSource.getRepository(UserSessionEntity);
    const tokenRepo = dataSource.getRepository(UserSessionTokenEntity);

    if (auth.sessionId) {
      const session = await sessionRepo.findOne({
        where: { id: auth.sessionId },
      });
      expect(session).toBeTruthy();
      expect(session?.revokedAt).toBeInstanceOf(Date);
      expect(session?.revokeReason).toBeTruthy();

      const sessionTokens = await tokenRepo.find({
        where: { session: { id: auth.sessionId } },
      });
      for (const tokenRow of sessionTokens) {
        expect(tokenRow.status).toBe(UserSessionTokenStatusEnum.REVOKED);
      }
    }
    expect(getregistrationTokenSpy).toHaveBeenCalledTimes(1);
  });

  it('logs out cleanly using auth cookie from login response', async () => {
    const auth = await registerAndLogin();

    const cookieHeader = auth.cookies
      .map((c) => c.split(';')[0])
      .filter(Boolean)
      .join('; ');

    const targetCookie = cookieHeader || `${cookieName}=${auth.accessToken}`;
    // console.log('targetCookie: +++++++++++++++ ', targetCookie);

    const logoutRes = await http
      .delete(logoutPath)
      .set('Cookie', targetCookie)
      .expect(200);

    expect(logoutRes.body).toMatchObject({
      success: true,
      data: { logout: 'success' },
    });

    if (auth.sessionId) {
      const session = await dataSource
        .getRepository(UserSessionEntity)
        .findOne({ where: { id: auth.sessionId } });
      expect(session?.revokedAt).toBeInstanceOf(Date);
    }
  });

  it('revokes only the active logged-in session while leaving another session active', async () => {
    const payload = createRegistrationPayload();
    const sessionA = await registerAndLogin({
      email: payload.email,
      password: payload.password,
    });

    const loginBRes = await http
      .post(loginPath)
      .send({ email: sessionA.email, password: sessionA.password })
      .expect((res) => {
        expect([200, 201]).toContain(res.status);
      });

    const rawCookiesB = loginBRes.headers['set-cookie'];
    const cookiesB = Array.isArray(rawCookiesB)
      ? rawCookiesB
      : rawCookiesB
        ? [rawCookiesB]
        : [];
    const tokenB = extractAccessToken(
      loginBRes.body as Record<string, unknown>,
      cookiesB,
      cookieName,
    );
    const claimsB = customJwtService.verify(tokenB);
    const sessionIdB = claimsB.sid as string | undefined;

    await http
      .delete(logoutPath)
      .set('Authorization', `Bearer ${sessionA.accessToken}`)
      .expect(200);

    const sessionRepo = dataSource.getRepository(UserSessionEntity);

    if (sessionA.sessionId) {
      const updatedA = await sessionRepo.findOne({
        where: { id: sessionA.sessionId },
      });
      expect(updatedA?.revokedAt).toBeInstanceOf(Date);
    }

    if (sessionIdB) {
      const updatedB = await sessionRepo.findOne({
        where: { id: sessionIdB },
      });
      expect(updatedB?.revokedAt).toBeNull();
    }
  });

  it('rejects logout without a token or with an invalid/expired token', async () => {
    await http.delete(logoutPath).expect(401);

    await http
      .delete(logoutPath)
      .set('Authorization', 'Bearer invalid.jwt.token')
      .expect(401);
  });

  it('rejects logout when authenticated with a non-ACCESS_TOKEN auth type (API Key)', async () => {
    const res = await http
      .delete(logoutPath)
      .set('x-api-key', process.env.TEST_API_KEY || 'test-api-key')
      .expect((r) => {
        expect([400, 401]).toContain(r.status);
      });

    if (res.status === 400) {
      expect(JSON.stringify(res.body)).toContain('Cannot logout with API Key');
    }
    if (res.status === 401) {
      expect(res.body.message).toBe('Invalid or expired API key');
    }
  });

  it('blocks protected or refresh actions after session revocation', async () => {
    const auth = await registerAndLogin();

    await http
      .delete(logoutPath)
      .set('Authorization', `Bearer ${auth.accessToken}`)
      .expect(200);
    // console.log('auth.refreshToken: ', auth.refreshToken);

    if (auth.refreshToken) {
      const res = await http
        .post('/api/v1/auth/refresh')
        .set({ 'X-REFRESH-TOKEN': auth.refreshToken })
        .set({
          'set-cookie': [
            `${process.env.AUTH_REFRESH_COOKIE_NAME}:${auth.refreshToken}`,
          ],
        })
        .expect((r) => {
          expect([401, 403]).toContain(r.status);
        });
      expect(res.body.message).toBe('Invalid refresh token');
    }
  });
});
