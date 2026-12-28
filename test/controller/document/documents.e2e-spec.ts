import { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { randomBytes, randomUUID } from 'node:crypto';
import { uuidv7 } from 'uuidv7';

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
  DocumentStatusEnum,
  OrganisationMembershipStatusEnum,
  RoleEnum,
  TOrganisationMembershipStatusEnum,
  TRoleEnum,
} from '@/database/database.enums';
import { DocumentPermissionEntity } from '@/document-permissions/document-permission.entity';
import { DocumentEntity } from '@/document/document.entity';
// import { logMemory } from '@/test/fixtures/helpers/logMemory';

describe('Documents Lifecycle, Scope, Permissions and Trash (e2e)', () => {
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

  let secondOrgId: string;
  let secondOrgToken: string;

  const createdUserIds: string[] = [];
  const createdOrgIds: string[] = [];
  const createdDocumentIds: string[] = [];

  const documentsUrl = 'documents';

  const createRegistrationPayload = (prefix = 'doc-e2e') => {
    const uniqueId = randomUUID().replace(/-/g, '');
    return {
      email: `${prefix}-${uniqueId}@example.com`,
      password: 'StrongPassword123#',
      confirmPassword: 'StrongPassword123#',
      acceptTerms: true,
      firstname: 'Ada',
      lastname: 'Johnson',
      organisationName: `Documents E2E Org ${uniqueId}`,
      organisationDescription: 'Documents E2E test org.',
      organisationEmail: `doc-org-${uniqueId}@example.com`,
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
    status: TOrganisationMembershipStatusEnum = OrganisationMembershipStatusEnum.ACTIVE,
    permissions: string[] = [],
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

    const email = `doc-member-${randomUUID().slice(0, 8)}@example.com`;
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
      roleId: role.id,
      accessToken: loginRes.body.data.accessToken as string,
    };
  };

  beforeAll(async () => {
    // logMemory('BEFORE APP CREATION');
    app = await createE2eApp();
    // logMemory('AFTER APP CREATION');
    http = createHttpClient(app);
    dataSource = app.get(DataSource);
    emailVerificationService = app.get(EmailVerificationService);
    passwordService = app.get(PasswordService);

    const initialToken = randomBytes(32).toString('base64url');
    getTokenSpy = jest
      .spyOn(emailVerificationService as any, 'getToken')
      .mockReturnValue(initialToken);

    const ownerPayload = createRegistrationPayload('doc-owner');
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

    const secondOrg = await registerVerifyAndLogin('doc-other-org');
    secondOrgId = secondOrg.orgId;
    secondOrgToken = secondOrg.accessToken;
    for (const permName of Object.values(PermissionEnum.DOCUMENT)) {
      await grantPermissionToMembership(secondOrg.membershipId, permName);
    }
  });

  afterAll(async () => {
    if (dataSource?.isInitialized) {
      if (createdDocumentIds.length > 0) {
        await dataSource
          .getRepository(DocumentPermissionEntity)
          .createQueryBuilder()
          .delete()
          .where('"document_id" IN (:...ids)', {
            ids: createdDocumentIds,
          })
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
      // logMemory('AFTER APP CLOSE');
    }
  });

  it('should return 401 when unauthenticated', async () => {
    const res = await http.post(documentsUrl).send({
      title: 'Unauth doc',
      content: 'Should fail',
    });

    expect(res.statusCode).toBe(401);
  });

  describe('Document creation & PRIVATE visibility', () => {
    it('should create a document defaulting to PRIVATE and hide it from other members', async () => {
      const member = await createMemberInOrg(
        ownerOrgId,
        RoleEnum.ORG_MEMBER,
        undefined,
        [PermissionEnum.DOCUMENT.READ, PermissionEnum.DOCUMENT.UPDATE],
      );

      const res = await http
        .post(documentsUrl)
        .set('Authorization', `Bearer ${ownerAccessToken}`)
        .send({
          title: '  Private Architecture Note  ',
          content: 'Secret draft',
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      const docId: string = res.body.data.id;
      createdDocumentIds.push(docId);

      expect(res.body.data.title).toBe('Private Architecture Note');
      expect(res.body.data.status).toBe(DocumentStatusEnum.PRIVATE);
      expect(res.body.data.creatorMembershipId).toBe(ownerMembershipId);
      expect(res.body.data.isDeleted).toBe(false);
      expect(res.body.data.deletedAt).toBeNull();

      // creator can read
      await http
        .get(`${documentsUrl}/${docId}`)
        .set('Authorization', `Bearer ${ownerAccessToken}`)
        .expect(200);

      // another member in the same org cannot read PRIVATE doc
      const memberGet = await http
        .get(`${documentsUrl}/${docId}`)
        .set('Authorization', `Bearer ${member.accessToken}`);
      expect([403, 404]).toContain(memberGet.statusCode);

      // another org cannot access
      const otherOrgGet = await http
        .get(`${documentsUrl}/${docId}`)
        .set('Authorization', `Bearer ${secondOrgToken}`);
      expect([404]).toContain(otherOrgGet.statusCode);
    });
  });

  describe('Publishing, permissions & roleId scope', () => {
    it('should publish PRIVATE to ACTIVE, grant permission, and enforce access levels', async () => {
      const viewer = await createMemberInOrg(
        ownerOrgId,
        RoleEnum.ORG_MEMBER,
        undefined,
        [PermissionEnum.DOCUMENT.READ, PermissionEnum.DOCUMENT.UPDATE],
      );

      const createRes = await http
        .post(documentsUrl)
        .set('Authorization', `Bearer ${ownerAccessToken}`)
        .send({ title: 'Shared Runbook', content: 'v1' })
        .expect(201);

      const docId: string = createRes.body.data.id;
      createdDocumentIds.push(docId);

      // Cannot grant permissions while PRIVATE
      const grantWhilePrivate = await http
        .post(`${documentsUrl}/${docId}/permissions`)
        .set('Authorization', `Bearer ${ownerAccessToken}`)
        .send({
          membershipId: viewer.membershipId,
          accessLevel: DocumentAccessLevelEnum.VIEWER,
        });
      expect([400, 403]).toContain(grantWhilePrivate.statusCode);

      // Publish to ACTIVE
      const pubRes = await http
        .post(`${documentsUrl}/${docId}/publish`)
        .set('Authorization', `Bearer ${ownerAccessToken}`)
        .send({})
        .expect((r) => expect([200, 201]).toContain(r.statusCode));

      expect(pubRes.body.data.status).toBe(DocumentStatusEnum.ACTIVE);

      // grant VIEWER access
      await http
        .post(`${documentsUrl}/${docId}/permissions`)
        .set('Authorization', `Bearer ${ownerAccessToken}`)
        .send({
          membershipId: viewer.membershipId,
          accessLevel: DocumentAccessLevelEnum.VIEWER,
        })
        .expect((r) => expect([200, 201]).toContain(r.statusCode));

      // VIEWER can read
      await http
        .get(`${documentsUrl}/${docId}`)
        .set('Authorization', `Bearer ${viewer.accessToken}`)
        .expect(200);

      // VIEWER cannot edit
      const patchRes = await http
        .patch(`${documentsUrl}/${docId}`)
        .set('Authorization', `Bearer ${viewer.accessToken}`)
        .send({ content: 'Unauthorized edit' });
      expect([400, 403]).toContain(patchRes.statusCode);

      // revoke permission
      await http
        .post(
          `${documentsUrl}/${docId}/permissions/revoke/${viewer.membershipId}`,
        )
        .set('Authorization', `Bearer ${ownerAccessToken}`)
        .expect((r) => expect([200, 201]).toContain(r.statusCode));

      const afterRevoke = await http
        .get(`${documentsUrl}/${docId}`)
        .set('Authorization', `Bearer ${viewer.accessToken}`);
      expect([403, 404]).toContain(afterRevoke.statusCode);
    });

    it('should enforce roleId scope even when a permission grant exists', async () => {
      const memberRole = await dataSource
        .getRepository(RoleEntity)
        .findOne({ where: { name: RoleEnum.ORG_MEMBER } });

      const subAdmin = await createMemberInOrg(
        ownerOrgId,
        RoleEnum.ORG_SUB_ADMIN,
        undefined,
        [PermissionEnum.DOCUMENT.READ],
      );

      const createRes = await http
        .post(documentsUrl)
        .set('Authorization', `Bearer ${ownerAccessToken}`)
        .send({
          title: 'Member-scoped Doc',
          roleId: memberRole!.id,
        })
        .expect(201);

      const docId: string = createRes.body.data.id;
      createdDocumentIds.push(docId);

      await http
        .post(`${documentsUrl}/${docId}/publish`)
        .set('Authorization', `Bearer ${ownerAccessToken}`)
        .send({ roleId: memberRole!.id })
        .expect((r) => expect([200, 201]).toContain(r.statusCode));

      // granting to ORG_SUB_ADMIN should fail scope compatibility
      const grantRes = await http
        .post(`${documentsUrl}/${docId}/permissions`)
        .set('Authorization', `Bearer ${ownerAccessToken}`)
        .send({
          membershipId: subAdmin.membershipId,
          accessLevel: DocumentAccessLevelEnum.EDITOR,
        });
      expect([400, 403]).toContain(grantRes.statusCode);
    });
  });

  describe('Archive, trash & restore flows', () => {
    it('should archive and restore from archive, and move to trash and restore from trash', async () => {
      const createRes = await http
        .post(documentsUrl)
        .set('Authorization', `Bearer ${ownerAccessToken}`)
        .send({ title: 'Lifecycle Doc', content: 'Body' })
        .expect(201);

      const docId: string = createRes.body.data.id;
      createdDocumentIds.push(docId);

      await http
        .post(`${documentsUrl}/${docId}/publish`)
        .set('Authorization', `Bearer ${ownerAccessToken}`)
        .send({})
        .expect((r) => expect([200, 201]).toContain(r.statusCode));

      // archive
      const archiveRes = await http
        .post(`${documentsUrl}/${docId}/archive`)
        .set('Authorization', `Bearer ${ownerAccessToken}`)
        .expect((r) => expect([200, 201]).toContain(r.statusCode));
      expect(archiveRes.body.data.status).toBe(DocumentStatusEnum.ARCHIVED);

      // cannot edit archived document
      const editArchived = await http
        .patch(`${documentsUrl}/${docId}`)
        .set('Authorization', `Bearer ${ownerAccessToken}`)
        .send({ title: 'Should not update while archived' });
      expect([400, 403]).toContain(editArchived.statusCode);

      // restore from archive back to ACTIVE
      const restoreArchRes = await http
        .post(`${documentsUrl}/${docId}/archive/restore`)
        .set('Authorization', `Bearer ${ownerAccessToken}`)
        .expect((r) => expect([200, 201]).toContain(r.statusCode));
      expect(restoreArchRes.body.data.status).toBe(DocumentStatusEnum.ACTIVE);

      // move to trash
      const trashRes = await http
        .delete(`${documentsUrl}/${docId}/trash`)
        .set('Authorization', `Bearer ${ownerAccessToken}`)
        .expect(200);
      expect(trashRes.body.data.isDeleted).toBe(true);
      expect(trashRes.body.data.deletedAt).toBeTruthy();

      // hidden from normal GET by ID
      const getTrashed = await http
        .get(`${documentsUrl}/${docId}`)
        .set('Authorization', `Bearer ${ownerAccessToken}`);
      expect([400, 404]).toContain(getTrashed.statusCode);

      // restore from trash
      const restoreTrashRes = await http
        .post(`${documentsUrl}/${docId}/trash/restore`)
        .set('Authorization', `Bearer ${ownerAccessToken}`)
        .expect((r) => expect([200, 201]).toContain(r.statusCode));
      expect(restoreTrashRes.body.data.isDeleted).toBe(false);
      expect(restoreTrashRes.body.data.deletedAt).toBeNull();
      expect(restoreTrashRes.body.data.status).toBe(DocumentStatusEnum.ACTIVE);

      // list includes restored document
      const listRes = await http
        .get(documentsUrl)
        .set('Authorization', `Bearer ${ownerAccessToken}`)
        .expect(200);
      expect(Array.isArray(listRes.body.data)).toBe(true);
      expect(
        listRes.body.data.some((d: { id: string }) => d.id === docId),
      ).toBe(true);
    });

    it('should reject invalid UUID format on documentId param', async () => {
      await http
        .get(`${documentsUrl}/not-a-valid-uuid`)
        .set('Authorization', `Bearer ${ownerAccessToken}`)
        .expect(400);
    });
  });
});
