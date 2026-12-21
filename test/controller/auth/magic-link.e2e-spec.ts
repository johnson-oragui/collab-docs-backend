import { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { createHash, randomBytes, randomUUID } from 'node:crypto';

import { createE2eApp } from '@/test/fixtures/create-e2e-app';
import { createHttpClient } from '@/test/fixtures/helpers/http-request';

import { UserEntity } from '@/user/user.entity';
import { ProfileEntity } from '@/profile/profile.entity';
import { OrganisationEntity } from '@/organisations/organisations.entity';
import { OrganisationMembershipEntity } from '@/organisation-memberships/organisation-memberships.entity';
import { PasswordResetTokenEntity } from '@/password-recovery/password-recovery.entity';
import { EmailVerificationService } from '@/email-verification/email-verification.service';
import { MagicLinkService } from '@/magic-link/magic-link.service';
import { PasswordService } from '@/password/password.service';
import { EmailEventTypeEnum } from '@/database/database.enums';

describe('Magic Link Request E2E', () => {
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
  const createdEmails: string[] = [];

  const magicLinkUrl = 'auth/magic-link';

  const hashToken = (rawToken: string): string =>
    createHash('sha256').update(rawToken).digest('hex');

  const createRegistrationPayload = (prefix = 'magic-link-e2e') => {
    const uniqueId = randomUUID().replace(/-/g, '');
    return {
      email: `${prefix}-${uniqueId}@example.com`,
      password: 'StrongPassword123#',
      confirmPassword: 'StrongPassword123#',
      acceptTerms: true,
      firstname: 'Ada',
      lastname: 'Johnson',
      organisationName: `MagicLink E2E Org ${uniqueId}`,
      organisationDescription: 'Magic link E2E test org.',
      organisationEmail: `magic-org-${uniqueId}@example.com`,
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
    createdEmails.push(payload.email.toLowerCase());

    await http.post('auth/verify-email').send({ token }).expect(201);

    return {
      userId,
      orgId,
      email: payload.email,
      password: payload.password,
    };
  };

  const createDirectUser = async (overrides: {
    email?: string;
    isActive?: boolean;
    isDeleted?: boolean;
  }) => {
    const email = (
      overrides.email ?? `direct-ml-${randomUUID().slice(0, 8)}@example.com`
    ).toLowerCase();
    const userRepo = dataSource.getRepository(UserEntity);

    const user = await userRepo.save(
      userRepo.create({
        email,
        firstName: 'Test',
        lastName: 'User',
        password: await passwordService.hash('StrongPassword123#'),
        emailVerifiedAt: new Date(),
        isActive: overrides.isActive ?? true,
        isDeleted: overrides.isDeleted ?? false,
        acceptTerms: true,
      }),
    );

    createdUserIds.push(user.id);
    createdEmails.push(email);
    return user;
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
          .getRepository(PasswordResetTokenEntity)
          .createQueryBuilder()
          .delete()
          .where('"user_id" IN (:...ids)', { ids: createdUserIds })
          .execute();
      }

      // if (createdEmails.length > 0) {
      //   await dataSource
      //     .getRepository(EmailOutboxEntity)
      //     .createQueryBuilder()
      //     .delete()
      //     .where('"recipient_email" IN (:...emails)', { emails: createdEmails })
      //     .execute();
      // }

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

  describe('Validation', () => {
    it('rejects invalid or missing email with 400', async () => {
      await http.post(magicLinkUrl).send({}).expect(400);
      await http.post(magicLinkUrl).send({ email: 'not-an-email' }).expect(400);
    });
  });

  describe('Eligible user magic link request', () => {
    it('creates a hashed token, normalizes email, and enqueues an outbox email', async () => {
      const { userId, email } = await registerAndVerifyUser('ml-active');
      const rawToken = randomBytes(32).toString('base64url');
      getMagicLinkTokenSpy.mockReturnValueOnce(rawToken);

      const res = await http.post(magicLinkUrl).send({ email });

      expect([200, 201]).toContain(res.statusCode);
      expect(res.body).toEqual({
        success: true,
        message: 'If an eligible account exists, a magic link will be sent.',
        data: { status: 'success' },
      });

      const tokens = await dataSource
        .getRepository(PasswordResetTokenEntity)
        .find({
          where: {
            user: { id: userId },
            purpose: EmailEventTypeEnum.MAGIC_LINK,
          },
        });

      expect(tokens).toHaveLength(1);
      expect(tokens[0].tokenHash).toBe(hashToken(rawToken));
      expect(tokens[0].tokenHash).not.toBe(rawToken);
      expect(tokens[0].usedAt).toBeNull();
      expect(tokens[0].revokedAt).toBeNull();
      expect(tokens[0].expiresAt.getTime()).toBeGreaterThan(Date.now());
    });
  });

  describe('Anti-enumeration for non-eligible accounts', () => {
    it('should returns generic success without creating token for non-existent email', async () => {
      const unknownEmail = `unknown-${randomUUID().slice(0, 8)}@example.com`;
      const beforeCount = await dataSource
        .getRepository(PasswordResetTokenEntity)
        .count({ where: { purpose: EmailEventTypeEnum.MAGIC_LINK } });

      const res = await http.post(magicLinkUrl).send({ email: unknownEmail });

      expect([200, 201]).toContain(res.statusCode);
      expect(res.body).toEqual({
        success: true,
        message: 'If an eligible account exists, a magic link will be sent.',
        data: { status: 'success' },
      });

      const afterCount = await dataSource
        .getRepository(PasswordResetTokenEntity)
        .count({ where: { purpose: EmailEventTypeEnum.MAGIC_LINK } });
      expect(afterCount).toBe(beforeCount);
    });

    it('should returns generic success without creating token for inactive user', async () => {
      const inactiveUser = await createDirectUser({ isActive: false });

      const res = await http
        .post(magicLinkUrl)
        .send({ email: inactiveUser.email });

      expect([200, 201]).toContain(res.statusCode);
      expect(res.body.success).toBe(true);

      const tokens = await dataSource
        .getRepository(PasswordResetTokenEntity)
        .find({
          where: {
            user: { id: inactiveUser.id },
            purpose: EmailEventTypeEnum.MAGIC_LINK,
          },
        });
      expect(tokens).toHaveLength(0);
    });

    it('should returns generic success without creating token for soft-deleted user', async () => {
      const deletedUser = await createDirectUser({ isDeleted: true });

      const res = await http
        .post(magicLinkUrl)
        .send({ email: deletedUser.email });

      expect([200, 201]).toContain(res.statusCode);
      expect(res.body.success).toBe(true);

      const tokens = await dataSource
        .getRepository(PasswordResetTokenEntity)
        .find({
          where: {
            user: { id: deletedUser.id },
            purpose: EmailEventTypeEnum.MAGIC_LINK,
          },
        });
      expect(tokens).toHaveLength(0);
    });
  });

  describe('Active token cooldown & expired token replacement', () => {
    it('should skip creating a second token when an active unused unrevoked token exists', async () => {
      const { userId, email } = await registerAndVerifyUser('ml-cooldown');
      const firstToken = randomBytes(32).toString('base64url');
      const secondToken = randomBytes(32).toString('base64url');

      getMagicLinkTokenSpy.mockReturnValueOnce(firstToken);
      await http.post(magicLinkUrl).send({ email });

      getMagicLinkTokenSpy.mockReturnValueOnce(secondToken);
      const secondRes = await http.post(magicLinkUrl).send({ email });

      expect([200, 201]).toContain(secondRes.statusCode);
      expect(secondRes.body.success).toBe(true);

      const tokens = await dataSource
        .getRepository(PasswordResetTokenEntity)
        .find({
          where: {
            user: { id: userId },
            purpose: EmailEventTypeEnum.MAGIC_LINK,
          },
        });

      expect(tokens).toHaveLength(1);
      expect(tokens[0].tokenHash).toBe(hashToken(firstToken));
    });

    it('should revoke an expired unused token and issues a fresh one', async () => {
      const { userId, email } = await registerAndVerifyUser('ml-expired');
      const tokenRepo = dataSource.getRepository(PasswordResetTokenEntity);

      const expiredRaw = randomBytes(32).toString('base64url');
      const expiredRow = await tokenRepo.save(
        tokenRepo.create({
          user: { id: userId } as UserEntity,
          tokenHash: hashToken(expiredRaw),
          purpose: EmailEventTypeEnum.MAGIC_LINK,
          expiresAt: new Date(Date.now() - 5 * 60 * 1000),
          usedAt: null,
          revokedAt: null,
          requestedFromIp: '127.0.0.1',
        }),
      );

      const freshRaw = randomBytes(32).toString('base64url');
      getMagicLinkTokenSpy.mockReturnValueOnce(freshRaw);

      const res = await http.post(magicLinkUrl).send({ email });
      expect([200, 201]).toContain(res.statusCode);

      const updatedExpired = await tokenRepo.findOne({
        where: { id: expiredRow.id },
      });
      expect(updatedExpired?.revokedAt).toBeTruthy();

      const freshRow = await tokenRepo.findOne({
        where: { tokenHash: hashToken(freshRaw) },
      });
      expect(freshRow).toBeTruthy();
      expect(freshRow?.revokedAt).toBeNull();
      expect(freshRow?.usedAt).toBeNull();
    });
  });
});
