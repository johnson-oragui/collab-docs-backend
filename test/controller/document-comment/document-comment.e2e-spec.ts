import { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { randomBytes, randomUUID } from 'node:crypto';

import { createE2eApp } from '@/test/fixtures/create-e2e-app';
import { createHttpClient } from '@/test/fixtures/helpers/http-request';

import { UserEntity } from '@/user/user.entity';
import { ProfileEntity } from '@/profile/profile.entity';
import { OrganisationEntity } from '@/organisations/organisations.entity';
import { OrganisationMembershipEntity } from '@/organisation-memberships/organisation-memberships.entity';
import { MembershipPermissionEntity } from '@/membership_permissions/membership_permissions.entity';
import { PermissionEntity } from '@/permissions/permissions.entity';
import { RoleEntity } from '@/roles/roles.entity';
import { UserSessionTokenEntity } from '@/user-session-token/user-session-token.entity';
import { UserSessionEntity } from '@/user_sessions/user-session.entity';
import { EmailVerificationService } from '@/email-verification/email-verification.service';
import { PasswordService } from '@/password/password.service';
import { PermissionEnum } from '@/permissions/permission.registry';
import {
  DocumentAccessLevelEnum,
  OrganisationMembershipStatusEnum,
  RoleEnum,
  TOrganisationMembershipStatusEnum,
  TRoleEnum,
} from '@/database/database.enums';
import { DocumentPermissionEntity } from '@/document-permissions/document-permission.entity';
import { DocumentCommentEntity } from '@/document-comment/document-comment.entity';
import { DocumentEntity } from '@/document/document.entity';

describe('Document Comments E2E', () => {
  let app: INestApplication;
  let http: ReturnType<typeof createHttpClient>;
  let dataSource: DataSource;
  let emailVerificationService: EmailVerificationService;
  let passwordService: PasswordService;

  let ownerAccessToken: string;
  let ownerUserId: string;
  let ownerMembershipId: string;
  let ownerOrgId: string;
  let password: string;
  let getTokenSpy: jest.SpyInstance;

  let secondOrgToken: string;
  let sharedActiveDocId: string;

  const createdUserIds: string[] = [];
  const createdOrgIds: string[] = [];
  const createdDocumentIds: string[] = [];
  const createdCommentIds: string[] = [];

  const documentsUrl = 'documents';

  const commentsUrl = (docId: string, commentId?: string) =>
    commentId
      ? `${documentsUrl}/${docId}/comments/${commentId}`
      : `${documentsUrl}/${docId}/comments`;

  const createRegistrationPayload = (prefix = 'comment-e2e') => {
    const uniqueId = randomUUID().replace(/-/g, '');
    return {
      email: `${prefix}-${uniqueId}@example.com`,
      password: 'StrongPassword123#',
      confirmPassword: 'StrongPassword123#',
      acceptTerms: true,
      firstname: 'Ada',
      lastname: 'Johnson',
      organisationName: `Comments E2E Org ${uniqueId}`,
      organisationDescription: 'Document comments E2E test org.',
      organisationEmail: `comment-org-${uniqueId}@example.com`,
    };
  };

  const registerVerifyAndLogin = async (prefix: string) => {
    const payload = createRegistrationPayload(prefix);
    const token = randomBytes(32).toString('base64url');
    getTokenSpy.mockReturnValueOnce(token);

    const regRes = await http.post('auth/register').send(payload).expect(201);

    const userId: string = regRes.body.data.user.id;
    const orgId: string = regRes.body.data.organisation.id;
    createdUserIds.push(userId);
    createdOrgIds.push(orgId);

    await http.post('auth/verify-email').send({ token }).expect(201);

    const loginRes = await http
      .post('auth/login')
      .send({ email: payload.email, password: payload.password })
      .expect(200);

    const membership = await dataSource
      .getRepository(OrganisationMembershipEntity)
      .findOne({
        where: {
          user: { id: userId },
          organisation: { id: orgId },
        },
      });

    return {
      userId,
      orgId,
      membershipId: membership!.id,
      password: payload.password,
      accessToken: loginRes.body.data.accessToken as string,
    };
  };

  const grantPermissionToMembership = async (
    membershipId: string,
    permissionName: string,
  ) => {
    const permRepo = dataSource.getRepository(PermissionEntity);
    const mpRepo = dataSource.getRepository(MembershipPermissionEntity);

    const permission = await permRepo.findOne({
      where: { name: permissionName },
    });
    if (!permission) {
      throw new Error(`Permission ${permissionName} not seeded in test DB`);
    }

    const existing = await mpRepo.findOne({
      where: {
        membership: { id: membershipId },
        permission: { id: permission.id },
      },
    });
    if (!existing) {
      await mpRepo.save(
        mpRepo.create({
          membership: { id: membershipId } as OrganisationMembershipEntity,
          permission,
        }),
      );
    }
  };

  const createMemberInOrg = async (
    orgId: string,
    roleName: TRoleEnum,
    permissions: string[] = [],
    status: TOrganisationMembershipStatusEnum = OrganisationMembershipStatusEnum.ACTIVE,
  ) => {
    const userRepo = dataSource.getRepository(UserEntity);
    const membershipRepo = dataSource.getRepository(
      OrganisationMembershipEntity,
    );
    const roleRepo = dataSource.getRepository(RoleEntity);

    const role = await roleRepo.findOne({ where: { name: roleName } });
    if (!role) {
      throw new Error(`Role ${roleName} not seeded in test DB`);
    }

    const email = `comment-member-${randomUUID().slice(0, 8)}@example.com`;
    const user = await userRepo.save(
      userRepo.create({
        email,
        firstName: 'Alan',
        lastName: 'Johnson',
        password: await passwordService.hash(password),
        emailVerifiedAt: new Date(),
        isActive: true,
        acceptTerms: true,
      }),
    );
    createdUserIds.push(user.id);

    const membership = await membershipRepo.save(
      membershipRepo.create({
        user: { id: user.id } as UserEntity,
        organisation: { id: orgId } as OrganisationEntity,
        role,
        status,
      }),
    );

    for (const perm of permissions) {
      await grantPermissionToMembership(membership.id, perm);
    }

    const loginRes = await http
      .post('auth/login')
      .send({ email, password })
      .expect(200);

    return {
      userId: user.id,
      membershipId: membership.id,
      accessToken: loginRes.body.data.accessToken as string,
    };
  };

  const createAndPublishDocument = async (title = 'Comments Spec Doc') => {
    const createRes = await http
      .post(documentsUrl)
      .set('Authorization', `Bearer ${ownerAccessToken}`)
      .send({ title, content: 'Document body' })
      .expect(201);

    const docId: string = createRes.body.data.id;
    createdDocumentIds.push(docId);

    await http
      .post(`${documentsUrl}/${docId}/publish`)
      .set('Authorization', `Bearer ${ownerAccessToken}`)
      .send({})
      .expect((r) => expect([200, 201]).toContain(r.statusCode));

    return docId;
  };

  beforeAll(async () => {
    app = await createE2eApp();
    http = createHttpClient(app);
    dataSource = app.get(DataSource);
    emailVerificationService = app.get(EmailVerificationService);
    passwordService = app.get(PasswordService);

    const initialToken = randomBytes(32).toString('base64url');
    getTokenSpy = jest
      .spyOn(emailVerificationService as any, 'getToken')
      .mockReturnValue(initialToken);

    const ownerPayload = createRegistrationPayload('comment-owner');
    const regRes = await http
      .post('auth/register')
      .send(ownerPayload)
      .expect(201);

    ownerUserId = regRes.body.data.user.id;
    ownerOrgId = regRes.body.data.organisation.id;
    password = ownerPayload.password;
    createdUserIds.push(ownerUserId);
    createdOrgIds.push(ownerOrgId);

    await http
      .post('auth/verify-email')
      .send({ token: initialToken })
      .expect(201);

    const loginRes = await http
      .post('auth/login')
      .send({ email: ownerPayload.email, password: ownerPayload.password })
      .expect(200);

    ownerAccessToken = loginRes.body.data.accessToken;

    const ownerMembership = await dataSource
      .getRepository(OrganisationMembershipEntity)
      .findOne({
        where: {
          user: { id: ownerUserId },
          organisation: { id: ownerOrgId },
        },
      });
    ownerMembershipId = ownerMembership!.id;

    for (const permName of Object.values(PermissionEnum.DOCUMENT)) {
      await grantPermissionToMembership(ownerMembershipId, permName);
    }

    const secondOrg = await registerVerifyAndLogin('comment-other-org');
    secondOrgToken = secondOrg.accessToken;
    for (const permName of Object.values(PermissionEnum.DOCUMENT)) {
      await grantPermissionToMembership(secondOrg.membershipId, permName);
    }

    sharedActiveDocId = await createAndPublishDocument('Shared Active Doc');
  });

  afterAll(async () => {
    if (dataSource?.isInitialized) {
      if (createdCommentIds.length > 0) {
        await dataSource
          .getRepository(DocumentCommentEntity)
          .delete(createdCommentIds);
      }

      if (createdDocumentIds.length > 0) {
        await dataSource
          .getRepository(DocumentCommentEntity)
          .createQueryBuilder()
          .delete()
          .where('"document_id" IN (:...ids)', { ids: createdDocumentIds })
          .execute();

        await dataSource
          .getRepository(DocumentPermissionEntity)
          .createQueryBuilder()
          .delete()
          .where('"document_id" IN (:...ids)', { ids: createdDocumentIds })
          .execute();

        await dataSource
          .getRepository(DocumentEntity)
          .delete(createdDocumentIds);
      }

      if (createdUserIds.length > 0) {
        const memberships = await dataSource
          .getRepository(OrganisationMembershipEntity)
          .find({
            where: createdUserIds.map((id) => ({ user: { id } })),
          });
        const membershipIds = memberships.map((m) => m.id);

        if (membershipIds.length > 0) {
          await dataSource
            .getRepository(MembershipPermissionEntity)
            .createQueryBuilder()
            .delete()
            .where('"membership_id" IN (:...membershipIds)', { membershipIds })
            .execute();
        }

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
          .where('"organisation_id" IN (:...createdOrgIds)', { createdOrgIds })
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

    getTokenSpy?.mockRestore();

    if (app) {
      await app.close();
    }
  });

  it('returns 401 when unauthenticated', async () => {
    const res = await http
      .post(commentsUrl(sharedActiveDocId))
      .send({ content: 'Unauthenticated comment' });

    expect(res.statusCode).toBe(401);
  });

  describe('Comment creation & VIEWER restriction', () => {
    it('allows COMMENTER/EDITOR to create and list comments, while rejecting VIEWER', async () => {
      const viewer = await createMemberInOrg(ownerOrgId, RoleEnum.ORG_MEMBER, [
        PermissionEnum.DOCUMENT.READ,
      ]);
      const commenter = await createMemberInOrg(
        ownerOrgId,
        RoleEnum.ORG_MEMBER,
        [PermissionEnum.DOCUMENT.CREATE],
      );

      await http
        .post(`${documentsUrl}/${sharedActiveDocId}/permissions`)
        .set('Authorization', `Bearer ${ownerAccessToken}`)
        .send({
          membershipId: viewer.membershipId,
          accessLevel: DocumentAccessLevelEnum.VIEWER,
        })
        .expect((r) => expect([200, 201]).toContain(r.statusCode));

      await http
        .post(`${documentsUrl}/${sharedActiveDocId}/permissions`)
        .set('Authorization', `Bearer ${ownerAccessToken}`)
        .send({
          membershipId: commenter.membershipId,
          accessLevel: DocumentAccessLevelEnum.COMMENTER,
        })
        .expect((r) => expect([200, 201]).toContain(r.statusCode));

      // VIEWER can read comments, but cannot post
      await http
        .get(commentsUrl(sharedActiveDocId))
        .set('Authorization', `Bearer ${viewer.accessToken}`)
        .expect(200);

      const viewerPostRes = await http
        .post(commentsUrl(sharedActiveDocId))
        .set('Authorization', `Bearer ${viewer.accessToken}`)
        .send({ content: 'Viewer attempt' });
      expect([400, 403]).toContain(viewerPostRes.statusCode);

      // COMMENTER can create a comment
      const createRes = await http
        .post(commentsUrl(sharedActiveDocId))
        .set('Authorization', `Bearer ${commenter.accessToken}`)
        .send({ content: '  Looks solid for release.  ' })
        .expect(201);

      expect(createRes.body.success).toBe(true);
      const commentId: string = createRes.body.data.id;
      createdCommentIds.push(commentId);

      expect(createRes.body.data.content).toBe('Looks solid for release.');
      expect(createRes.body.data.authorMembershipId).toBe(
        commenter.membershipId,
      );
      expect(createRes.body.data.editedAt).toBeNull();
    });
  });

  describe('Author & moderator edits with editedAt', () => {
    it('allows author to edit and sets editedAt, blocks unrelated member, and allows MANAGER/admin edit', async () => {
      const author = await createMemberInOrg(ownerOrgId, RoleEnum.ORG_MEMBER, [
        PermissionEnum.DOCUMENT.CREATE,
      ]);
      const otherMember = await createMemberInOrg(
        ownerOrgId,
        RoleEnum.ORG_MEMBER,
        [PermissionEnum.DOCUMENT.READ],
      );
      const manager = await createMemberInOrg(ownerOrgId, RoleEnum.ORG_MEMBER, [
        PermissionEnum.DOCUMENT.CREATE,
        PermissionEnum.DOCUMENT.UPDATE,
        PermissionEnum.DOCUMENT.READ,
      ]);

      await http
        .post(`${documentsUrl}/${sharedActiveDocId}/permissions`)
        .set('Authorization', `Bearer ${ownerAccessToken}`)
        .send({
          membershipId: author.membershipId,
          accessLevel: DocumentAccessLevelEnum.EDITOR,
        })
        .expect((r) => expect([200, 201]).toContain(r.statusCode));

      await http
        .post(`${documentsUrl}/${sharedActiveDocId}/permissions`)
        .set('Authorization', `Bearer ${ownerAccessToken}`)
        .send({
          membershipId: otherMember.membershipId,
          accessLevel: DocumentAccessLevelEnum.COMMENTER,
        })
        .expect((r) => expect([200, 201]).toContain(r.statusCode));

      await http
        .post(`${documentsUrl}/${sharedActiveDocId}/permissions`)
        .set('Authorization', `Bearer ${ownerAccessToken}`)
        .send({
          membershipId: manager.membershipId,
          accessLevel: DocumentAccessLevelEnum.MANAGER,
        })
        .expect((r) => expect([200, 201]).toContain(r.statusCode));

      const createRes = await http
        .post(commentsUrl(sharedActiveDocId))
        .set('Authorization', `Bearer ${author.accessToken}`)
        .send({ content: 'Initial draft comment' })
        .expect(201);

      const commentId: string = createRes.body.data.id;
      createdCommentIds.push(commentId);
      expect(createRes.body.data.editedAt).toBeNull();

      // Unrelated commenter cannot edit author's comment
      const forbiddenEdit = await http
        .patch(commentsUrl(sharedActiveDocId, commentId))
        .set('Authorization', `Bearer ${otherMember.accessToken}`)
        .send({ content: 'Hijacked edit' });
      expect([400, 403]).toContain(forbiddenEdit.statusCode);

      // Author can edit and sets editedAt
      const authorEditRes = await http
        .patch(commentsUrl(sharedActiveDocId, commentId))
        .set('Authorization', `Bearer ${author.accessToken}`)
        .send({ content: 'Author revised comment' })
        .expect(200);

      expect(authorEditRes.body.data.content).toBe('Author revised comment');
      expect(authorEditRes.body.data.editedAt).toBeTruthy();
      const firstEditedAt = new Date(
        authorEditRes.body.data.editedAt,
      ).getTime();

      // Document MANAGER can moderate/edit comment
      const modEditRes = await http
        .patch(commentsUrl(sharedActiveDocId, commentId))
        .set('Authorization', `Bearer ${manager.accessToken}`)
        .send({ content: 'Moderator clarified comment' })
        .expect(200);

      expect(modEditRes.body.data.content).toBe('Moderator clarified comment');
      expect(
        new Date(modEditRes.body.data.editedAt).getTime(),
      ).toBeGreaterThanOrEqual(firstEditedAt);
    });
  });

  describe('Soft deletion & cross-org isolation', () => {
    it('soft-deletes comments so they disappear from list while preserving row in DB', async () => {
      const createRes = await http
        .post(commentsUrl(sharedActiveDocId))
        .set('Authorization', `Bearer ${ownerAccessToken}`)
        .send({ content: 'Temporary comment to delete' })
        .expect(201);

      const commentId: string = createRes.body.data.id;
      createdCommentIds.push(commentId);

      await http
        .delete(commentsUrl(sharedActiveDocId, commentId))
        .set('Authorization', `Bearer ${ownerAccessToken}`)
        .expect(200);

      const listRes = await http
        .get(commentsUrl(sharedActiveDocId))
        .set('Authorization', `Bearer ${ownerAccessToken}`)
        .expect(200);

      expect(
        listRes.body.data.some((c: { id: string }) => c.id === commentId),
      ).toBe(false);

      const dbRow = await dataSource
        .getRepository(DocumentCommentEntity)
        .findOne({ where: { id: commentId } });
      expect(dbRow).toBeTruthy();
      expect(dbRow!.isDeleted).toBe(true);
      expect(dbRow!.deletedAt).toBeTruthy();
    });

    it('isolates comments across organisations', async () => {
      const otherOrgList = await http
        .get(commentsUrl(sharedActiveDocId))
        .set('Authorization', `Bearer ${secondOrgToken}`);
      expect([400, 403, 404]).toContain(otherOrgList.statusCode);

      const otherOrgCreate = await http
        .post(commentsUrl(sharedActiveDocId))
        .set('Authorization', `Bearer ${secondOrgToken}`)
        .send({ content: 'Cross-org comment attempt' });
      expect([404]).toContain(otherOrgCreate.statusCode);
    });
  });
});
