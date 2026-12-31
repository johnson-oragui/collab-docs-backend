import { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { createHash, randomBytes, randomUUID } from 'node:crypto';

import { createE2eApp } from '@/test/fixtures/create-e2e-app';
import { createHttpClient } from '@/test/fixtures/helpers/http-request';

import { UserEntity } from '@/user/user.entity';
import { ProfileEntity } from '@/profile/profile.entity';
import { OrganisationEntity } from '@/organisations/organisations.entity';
import { OrganisationMembershipEntity } from '@/organisation-memberships/organisation-memberships.entity';
import { RoleEntity } from '@/roles/roles.entity';
import { PasswordResetTokenEntity } from '@/password-recovery/password-recovery.entity';
import { MagicLinkSessionEntity } from '@/magic-link/magic-link.entity';
import { UserSessionEntity } from '@/user_sessions/user-session.entity';
import { UserSessionTokenEntity } from '@/user-session-token/user-session-token.entity';
import { EmailVerificationService } from '@/email-verification/email-verification.service';
import { MagicLinkService } from '@/magic-link/magic-link.service';
import { PasswordService } from '@/password/password.service';
import {
  EmailEventTypeEnum,
  OrganisationMembershipStatusEnum,
  RoleEnum,
} from '@/database/database.enums';
import { MembershipPermissionEntity } from '@/membership_permissions/membership_permissions.entity';

describe('Magic Link Verify E2E', () => {
  let app: INestApplication;
  let http: ReturnType<typeof createHttpClient>;
  let dataSource: DataSource;
  let emailVerificationService: EmailVerificationService;
  let magicLinkService: MagicLinkService;
  let passwordService: PasswordService;

  let getVerificationTokenSpy: jest.SpyInstance;
  let getMagicLinkTokenSpy: jest.SpyInstance;

  const createdUserIds: string[] = [];
  const createdOrgIds: string[] = [];

  const verifyUrl = 'auth/magic-link/verify';

  const hashToken = (rawToken: string): string =>
    createHash('sha256').update(rawToken).digest('hex');

  const extractCookie = (
    setCookieHeader: string | string[] | undefined,
    cookieName: string,
  ): string | undefined => {
    const headers = Array.isArray(setCookieHeader)
      ? setCookieHeader
      : setCookieHeader
        ? [setCookieHeader]
        : [];
    const match = headers.find((h) => h.startsWith(`${cookieName}=`));
    if (!match) return undefined;
    return match.split(';')[0].slice(cookieName.length + 1);
  };

  const createRegistrationPayload = (prefix = 'ml-verify') => {
    const uniqueId = randomUUID().replace(/-/g, '');
    return {
      email: `${prefix}-${uniqueId}@example.com`,
      password: 'StrongPassword123#',
      confirmPassword: 'StrongPassword123#',
      acceptTerms: true,
      firstname: 'Ada',
      lastname: 'Johnson',
      organisationName: `ML Verify Org ${uniqueId}`,
      organisationDescription: 'Magic link verify E2E org.',
      organisationEmail: `ml-verify-org-${uniqueId}@example.com`,
    };
  };

  const registerAndVerifyUser = async (prefix: string) => {
    const payload = createRegistrationPayload(prefix);
    const token = randomBytes(32).toString('base64url');
    getVerificationTokenSpy.mockReturnValueOnce(token);

    const regRes = await http.post('auth/register').send(payload).expect(201);

    const userId: string = regRes.body.data.user.id;
    const orgId: string = regRes.body.data.organisation.id;
    createdUserIds.push(userId);
    createdOrgIds.push(orgId);

    await http.post('auth/verify-email').send({ token }).expect(201);

    return { userId, orgId, email: payload.email };
  };

  const seedMagicLinkToken = async (
    userId: string,
    opts?: {
      rawToken?: string;
      expiresAt?: Date;
      usedAt?: Date | null;
      revokedAt?: Date | null;
    },
  ) => {
    const rawToken = opts?.rawToken ?? randomBytes(32).toString('base64url');
    const repo = dataSource.getRepository(PasswordResetTokenEntity);

    const row = await repo.save(
      repo.create({
        user: { id: userId } as UserEntity,
        tokenHash: hashToken(rawToken),
        purpose: EmailEventTypeEnum.MAGIC_LINK,
        expiresAt: opts?.expiresAt ?? new Date(Date.now() + 15 * 60 * 1000),
        usedAt: opts?.usedAt ?? null,
        revokedAt: opts?.revokedAt ?? null,
        requestedFromIp: '127.0.0.1',
      }),
    );

    return { rawToken, tokenRow: row };
  };

  const addMembershipToOrg = async (
    userId: string,
    orgId: string,
    addMemberPermission: boolean = false,
  ) => {
    const roleRepo = dataSource.getRepository(RoleEntity);
    const membershipRepo = dataSource.getRepository(
      OrganisationMembershipEntity,
    );

    const role = await roleRepo.findOne({
      where: { name: RoleEnum.ORG_MEMBER },
      relations: { permissions: true },
    });
    if (!role) {
      throw new Error(`Role ${RoleEnum.ORG_MEMBER} not seeded in test DB`);
    }

    const membership = await membershipRepo.save(
      membershipRepo.create({
        user: { id: userId } as UserEntity,
        organisation: { id: orgId } as OrganisationEntity,
        role,
        status: OrganisationMembershipStatusEnum.ACTIVE,
        isDeleted: false,
      }),
    );

    if (addMemberPermission) {
      const membershipPermissionRepo = dataSource.getRepository(
        MembershipPermissionEntity,
      );
      await membershipPermissionRepo.save(
        membershipPermissionRepo.create({
          membership,
          permission: role.permissions[0],
        }),
      );
    }

    return membership;
  };

  beforeAll(async () => {
    app = await createE2eApp();
    http = createHttpClient(app);
    dataSource = app.get(DataSource);
    emailVerificationService = app.get(EmailVerificationService);
    magicLinkService = app.get(MagicLinkService);
    passwordService = app.get(PasswordService);

    getVerificationTokenSpy = jest
      .spyOn(emailVerificationService as any, 'getToken')
      .mockImplementation(() => randomBytes(32).toString('base64url'));

    getMagicLinkTokenSpy = jest
      .spyOn(magicLinkService as any, 'getToken')
      .mockImplementation(() => randomBytes(32).toString('base64url'));
  });

  afterAll(async () => {
    if (dataSource?.isInitialized) {
      if (createdUserIds.length > 0) {
        await dataSource
          .getRepository(MagicLinkSessionEntity)
          .createQueryBuilder()
          .delete()
          .where('"user_id" IN (:...ids)', { ids: createdUserIds })
          .execute();

        await dataSource
          .getRepository(PasswordResetTokenEntity)
          .createQueryBuilder()
          .delete()
          .where('"user_id" IN (:...ids)', { ids: createdUserIds })
          .execute();

        const sessions = await dataSource
          .getRepository(UserSessionEntity)
          .find({
            where: createdUserIds.map((userId) => ({ user: { id: userId } })),
          });
        const sessionIds = sessions.map((s) => s.id);
        if (sessionIds.length > 0) {
          await dataSource
            .getRepository(UserSessionTokenEntity)
            .createQueryBuilder()
            .delete()
            .where('"session_id" IN (:...sessionIds)', { sessionIds })
            .execute();
          await dataSource.getRepository(UserSessionEntity).delete(sessionIds);
        }
      }

      if (createdOrgIds.length > 0) {
        await dataSource
          .getRepository(OrganisationMembershipEntity)
          .createQueryBuilder()
          .delete()
          .where('"organisation_id" IN (:...orgIds)', { orgIds: createdOrgIds })
          .execute();
        await dataSource
          .getRepository(OrganisationEntity)
          .delete(createdOrgIds);
      }

      if (createdUserIds.length > 0) {
        const users = await dataSource.getRepository(UserEntity).find({
          where: createdUserIds.map((id) => ({ id })),
          relations: { profile: true },
        });
        await dataSource.getRepository(UserEntity).delete(createdUserIds);
        const profileIds = users
          .map((u) => u.profile?.id)
          .filter((id): id is string => Boolean(id));
        if (profileIds.length > 0) {
          await dataSource.getRepository(ProfileEntity).delete(profileIds);
        }
      }
    }

    getVerificationTokenSpy?.mockRestore();
    getMagicLinkTokenSpy?.mockRestore();

    if (app) {
      await app.close();
    }
  });

  describe('Input & cookie/organisationId validation', () => {
    it('should reject blank or oversized tokens with 400', async () => {
      await http.post(verifyUrl).send({ token: '   ' }).expect(400);
      await http
        .post(verifyUrl)
        .send({ token: 'a'.repeat(257) })
        .expect(400);
    });

    it('should reject mismatched organisationId and magic-link cookie pairs with 400', async () => {
      const { userId, orgId } = await registerAndVerifyUser('ml-mismatch');
      const { rawToken } = await seedMagicLinkToken(userId);

      // organisationId without cookie
      await http
        .post(verifyUrl)
        .send({ token: rawToken, organisationId: orgId })
        .expect(400);

      // cookie without organisationId
      await http
        .post(verifyUrl)
        .set('Cookie', `${magicLinkService.magicLinkCookieName}=fake.jwt.token`)
        .send({ token: rawToken })
        .expect(400);
    });
  });

  describe('Token validation & single-use consumption', () => {
    it('should reject unknown, expired, or already-used tokens', async () => {
      await http
        .post(verifyUrl)
        .send({ token: randomBytes(32).toString('base64url') })
        .expect(400);

      const { userId } = await registerAndVerifyUser('ml-expired-verify');
      const expired = await seedMagicLinkToken(userId, {
        expiresAt: new Date(Date.now() - 60_000),
      });
      await http.post(verifyUrl).send({ token: expired.rawToken }).expect(400);

      const used = await seedMagicLinkToken(userId, {
        usedAt: new Date(Date.now() - 30_000),
      });
      await http.post(verifyUrl).send({ token: used.rawToken }).expect(400);
    });
  });

  describe('Single-organisation login flow', () => {
    it('should consume token, sets auth cookies & X-REFRESH-TOKEN, and revokes sibling tokens', async () => {
      const { userId, orgId } = await registerAndVerifyUser('ml-single-org');
      const first = await seedMagicLinkToken(userId);
      console.log(JSON.stringify(first));
      const second = await seedMagicLinkToken(userId);

      const res = await http
        .post(verifyUrl)
        .send({ token: first.rawToken })
        .expect((r) => expect([200, 201]).toContain(r.statusCode));

      expect(res.body.success).toBe(true);
      expect(res.body.data.requiresOrganisationSelection).toBe(false);
      expect(res.body.data.organisationId).toBe(orgId);
      expect(res.body.data.accessToken).toBeTruthy();
      expect(res.headers['x-refresh-token']).toBeTruthy();

      const setCookie = res.headers['set-cookie'];
      expect(
        extractCookie(setCookie, magicLinkService.authCookieName),
      ).toBeTruthy();
      expect(
        extractCookie(setCookie, magicLinkService.authRefreshCookieName),
      ).toBeTruthy();

      const tokenRepo = dataSource.getRepository(PasswordResetTokenEntity);
      const updatedFirst = await tokenRepo.findOne({
        where: { id: first.tokenRow.id },
      });
      const updatedSecond = await tokenRepo.findOne({
        where: { id: second.tokenRow.id },
      });

      expect(updatedFirst?.usedAt).toBeTruthy();
      expect(updatedSecond?.revokedAt).toBeTruthy();

      // Replay of consumed token must fail
      await http.post(verifyUrl).send({ token: first.rawToken }).expect(400);
    });
  });

  describe('Multi-organisation selection & completion flow', () => {
    it('should issue selection cookie on first verify, then completes login with organisationId and consumes session', async () => {
      const { userId, orgId: orgOneId } =
        await registerAndVerifyUser('ml-multi-org');
      const otherOrgPayload = createRegistrationPayload('ml-second-org');
      const orgTwoRes = await http
        .post('auth/register')
        .send(otherOrgPayload)
        .expect(201);
      const orgTwoId: string = orgTwoRes.body.data.organisation.id;
      createdOrgIds.push(orgTwoId);
      createdUserIds.push(orgTwoRes.body.data.user.id);

      await addMembershipToOrg(userId, orgTwoId, true);

      const { rawToken, tokenRow } = await seedMagicLinkToken(userId);

      const step1 = await http
        .post(verifyUrl)
        .send({ token: rawToken })
        .expect((r) => expect([200, 201]).toContain(r.statusCode));

      expect(step1.body.data.requiresOrganisationSelection).toBe(true);
      expect(step1.body.data.organisations).toHaveLength(2);

      const selectionCookie = extractCookie(
        step1.headers['set-cookie'],
        magicLinkService.magicLinkCookieName,
      );
      expect(selectionCookie).toBeTruthy();
      console.log('selectionCookie: ', selectionCookie);

      // Unaffiliated org must be rejected with 403
      const unrelatedOrgId = randomUUID();
      const forbiddenRes = await http
        .post(verifyUrl)
        .set(
          'Cookie',
          `${magicLinkService.magicLinkCookieName}=${selectionCookie}`,
        )
        .send({ token: rawToken, organisationId: unrelatedOrgId });
      expect([400, 403]).toContain(forbiddenRes.statusCode);

      // Valid second org completes login and consumes MagicLinkSessionEntity
      const step2 = await http
        .post(verifyUrl)
        .set(
          'Cookie',
          `${magicLinkService.magicLinkCookieName}=${selectionCookie}`,
        )
        .send({ token: rawToken, organisationId: orgTwoId })
        .expect((r) => expect([200, 201]).toContain(r.statusCode));

      expect(step2.body.data.requiresOrganisationSelection).toBe(false);
      expect(step2.body.data.organisationId).toBe(orgTwoId);
      expect(step2.body.data.organisationId).not.toBe(orgOneId);
      expect(step2.headers['x-refresh-token']).toBeTruthy();

      const sessionRow = await dataSource
        .getRepository(MagicLinkSessionEntity)
        .findOne({ where: { tokenId: tokenRow.id } });
      expect(sessionRow?.consumedAt).toBeTruthy();

      // Replaying the consumed selection cookie must fail
      const replayRes = await http
        .post(verifyUrl)
        .set(
          'Cookie',
          `${magicLinkService.magicLinkCookieName}=${selectionCookie}`,
        )
        .send({ token: rawToken, organisationId: orgTwoId });
      expect([400, 401]).toContain(replayRes.statusCode);
    });
  });
  describe('Unassigned Permissions', () => {
    it('should throw 424 on unassigned permissions for member', async () => {
      const { userId, orgId: orgOneId } =
        await registerAndVerifyUser('ml-multi-org');
      const otherOrgPayload = createRegistrationPayload('ml-second-org');
      const orgTwoRes = await http
        .post('auth/register')
        .send(otherOrgPayload)
        .expect(201);
      const orgTwoId: string = orgTwoRes.body.data.organisation.id;
      createdOrgIds.push(orgTwoId);
      createdUserIds.push(orgTwoRes.body.data.user.id);

      await addMembershipToOrg(userId, orgTwoId, false);

      const { rawToken, tokenRow } = await seedMagicLinkToken(userId);

      const step1 = await http
        .post(verifyUrl)
        .send({ token: rawToken })
        .expect((r) => expect([200, 201]).toContain(r.statusCode));

      expect(step1.body.data.requiresOrganisationSelection).toBe(true);
      expect(step1.body.data.organisations).toHaveLength(2);

      const selectionCookie = extractCookie(
        step1.headers['set-cookie'],
        magicLinkService.magicLinkCookieName,
      );
      expect(selectionCookie).toBeTruthy();
      console.log('selectionCookie: ', selectionCookie);

      // Unaffiliated org must be rejected with 403
      const unrelatedOrgId = randomUUID();
      const forbiddenRes = await http
        .post(verifyUrl)
        .set(
          'Cookie',
          `${magicLinkService.magicLinkCookieName}=${selectionCookie}`,
        )
        .send({ token: rawToken, organisationId: unrelatedOrgId });
      expect([400, 403]).toContain(forbiddenRes.statusCode);

      // Valid second org completes login and rejected for having no permissions
      const res = await http
        .post(verifyUrl)
        .set(
          'Cookie',
          `${magicLinkService.magicLinkCookieName}=${selectionCookie}`,
        )
        .send({ token: rawToken, organisationId: orgTwoId })
        .expect((r) => expect([424]).toContain(r.statusCode));

      expect(res.body.message).toBe(
        'Account lacks active Permission(s). Contact your Organization Admin!',
      );
    });
  });
});
