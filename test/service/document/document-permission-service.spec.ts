import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import {
  DocumentAccessLevelEnum,
  DocumentStatusEnum,
} from '@/database/database.enums';
import { DocumentPermissionService } from '@/document-permissions/document-permissions.service';
import { DocumentPermissionEntity } from '@/document-permissions/document-permission.entity';
import { DocumentEntity } from '@/document/document.entity';
import { OrganisationMembershipEntity } from '@/organisation-memberships/organisation-memberships.entity';

describe('DocumentPermissionService (Unit)', () => {
  let service: DocumentPermissionService;
  let permissionRepo: jest.Mocked<
    Pick<Repository<DocumentPermissionEntity>, 'find' | 'findOne' | 'save'>
  >;

  const orgId = '11111111-1111-4111-8111-111111111111';
  const otherOrgId = '99999999-9999-4999-8999-999999999999';
  const creatorMembershipId = '22222222-2222-4222-8222-222222222222';
  const managerMembershipId = '33333333-3333-4333-8333-333333333333';
  const viewerMembershipId = '44444444-4444-4444-8444-444444444444';
  const targetMembershipId = '55555555-5555-4555-8555-555555555555';
  const adminMembershipId = '66666666-6666-4666-8666-666666666666';
  const roleAId = '77777777-7777-4777-8777-777777777777';
  const roleBId = '88888888-8888-4888-8888-888888888888';
  const docId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

  function makeDocument(
    overrides: Partial<DocumentEntity> = {},
  ): DocumentEntity {
    return {
      id: docId,
      organisationId: orgId,
      creatorMembershipId,
      title: 'Project Plan',
      content: 'Content',
      status: DocumentStatusEnum.ACTIVE,
      previousStatus: null,
      roleId: null,
      isDeleted: false,
      deletedAt: null,
      ...overrides,
    } as DocumentEntity;
  }

  function makeMembership(overrides: {
    id: string;
    organisationId?: string;
    roleId?: string | null;
  }) {
    return {
      id: overrides.id,
      organisationId: overrides.organisationId ?? orgId,
      roleId: overrides.roleId ?? null,
    } as never;
  }

  beforeEach(async () => {
    permissionRepo = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn().mockResolvedValue(null),
      save: jest.fn(async (entity) => ({
        id:
          (entity as { id?: string; documentId: string }).id ??
          'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        ...entity,
        generateId: () => {},
        documentId: '',
        document: {} as DocumentEntity,
        organisationMembershipId: '',
        organisationMembership: {} as OrganisationMembershipEntity,
        requestId: null,
        accessLevel: DocumentAccessLevelEnum.EDITOR,
        deletedAt: null,
        grantedByMembershipId: '',
        createdAt: new Date(),
        updatedAt: new Date(),
        isDeleted: false,
      })) as any,
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        DocumentPermissionService,
        {
          provide: getRepositoryToken(DocumentPermissionEntity),
          useValue: permissionRepo,
        },
      ],
    }).compile();

    service = moduleRef.get(DocumentPermissionService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('PRIVATE, ARCHIVED, and soft-deleted document guards', () => {
    it('throws NotFoundException when granting on a soft-deleted document', async () => {
      const doc = makeDocument({ isDeleted: true });

      await expect(
        service.grantOrUpdatePermission({
          document: doc,
          actorMembership: makeMembership({ id: creatorMembershipId }),
          targetMembership: makeMembership({ id: targetMembershipId }),
          accessLevel: DocumentAccessLevelEnum.VIEWER,
          hasOrgManagePermission: true,
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws ForbiddenException when granting on a PRIVATE document', async () => {
      const doc = makeDocument({ status: DocumentStatusEnum.PRIVATE });

      await expect(
        service.grantOrUpdatePermission({
          document: doc,
          actorMembership: makeMembership({ id: creatorMembershipId }),
          targetMembership: makeMembership({ id: targetMembershipId }),
          accessLevel: DocumentAccessLevelEnum.VIEWER,
          hasOrgManagePermission: true,
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('throws ForbiddenException when granting or revoking on an ARCHIVED document', async () => {
      const doc = makeDocument({ status: DocumentStatusEnum.ARCHIVED });

      await expect(
        service.grantOrUpdatePermission({
          document: doc,
          actorMembership: makeMembership({ id: creatorMembershipId }),
          targetMembership: makeMembership({ id: targetMembershipId }),
          accessLevel: DocumentAccessLevelEnum.EDITOR,
          hasOrgManagePermission: true,
        }),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        service.revokePermission({
          document: doc,
          targetMembershipId,
          actorMembership: makeMembership({ id: creatorMembershipId }),
          hasOrgManagePermission: true,
        }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('roleId scope compatibility', () => {
    it('throws BadRequestException when target membership roleId does not match document roleId', async () => {
      const doc = makeDocument({
        status: DocumentStatusEnum.ACTIVE,
        roleId: roleAId,
      });

      await expect(
        service.grantOrUpdatePermission({
          document: doc,
          actorMembership: makeMembership({
            id: creatorMembershipId,
            roleId: roleAId,
          }),
          targetMembership: makeMembership({
            id: targetMembershipId,
            roleId: roleBId,
          }),
          accessLevel: DocumentAccessLevelEnum.COMMENTER,
          hasOrgManagePermission: true,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws ForbiddenException when grantor roleId does not match document roleId', async () => {
      const doc = makeDocument({
        status: DocumentStatusEnum.ACTIVE,
        roleId: roleAId,
      });

      await expect(
        service.grantOrUpdatePermission({
          document: doc,
          actorMembership: makeMembership({
            id: adminMembershipId,
            roleId: roleBId,
          }),
          targetMembership: makeMembership({
            id: targetMembershipId,
            roleId: roleAId,
          }),
          accessLevel: DocumentAccessLevelEnum.VIEWER,
          hasOrgManagePermission: true,
          isOrgAdmin: true,
        }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('Grantor authority', () => {
    it('rejects when grantor lacks organisation manage permission or belongs to another organisation', async () => {
      const doc = makeDocument();

      await expect(
        service.grantOrUpdatePermission({
          document: doc,
          actorMembership: makeMembership({ id: creatorMembershipId }),
          targetMembership: makeMembership({ id: targetMembershipId }),
          accessLevel: DocumentAccessLevelEnum.VIEWER,
          hasOrgManagePermission: false,
        }),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        service.grantOrUpdatePermission({
          document: doc,
          actorMembership: makeMembership({
            id: creatorMembershipId,
            organisationId: otherOrgId,
          }),
          targetMembership: makeMembership({ id: targetMembershipId }),
          accessLevel: DocumentAccessLevelEnum.VIEWER,
          hasOrgManagePermission: true,
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('allows non-creator with MANAGER grant to grant permissions, but rejects VIEWER grant', async () => {
      const doc = makeDocument({
        creatorMembershipId: managerMembershipId,
      });

      permissionRepo.findOne.mockResolvedValueOnce({
        id: 'c1111111-1111-4111-8111-111111111111',
        documentId: docId,
        organisationMembershipId: managerMembershipId,
        accessLevel: DocumentAccessLevelEnum.MANAGER,
        isDeleted: false,
      } as DocumentPermissionEntity);

      const saved = await service.grantOrUpdatePermission({
        document: doc,
        actorMembership: makeMembership({ id: managerMembershipId }),
        targetMembership: makeMembership({ id: targetMembershipId }),
        accessLevel: DocumentAccessLevelEnum.MANAGER,
        hasOrgManagePermission: true,
      });
      expect(saved.accessLevel).toBe(DocumentAccessLevelEnum.EDITOR);

      permissionRepo.findOne.mockResolvedValueOnce({
        id: 'c2222222-2222-4222-8222-222222222222',
        documentId: docId,
        organisationMembershipId: viewerMembershipId,
        accessLevel: DocumentAccessLevelEnum.VIEWER,
        isDeleted: false,
      } as DocumentPermissionEntity);

      await expect(
        service.grantOrUpdatePermission({
          document: doc,
          actorMembership: makeMembership({ id: viewerMembershipId }),
          targetMembership: makeMembership({ id: targetMembershipId }),
          accessLevel: DocumentAccessLevelEnum.VIEWER,
          hasOrgManagePermission: true,
        }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('Soft-deleted grant reactivation & revocation', () => {
    it('reactivates an existing soft-deleted permission instead of creating a duplicate row', async () => {
      const doc = makeDocument();
      const softDeletedGrant = {
        id: 'd1111111-1111-4111-8111-111111111111',
        documentId: docId,
        organisationMembershipId: targetMembershipId,
        accessLevel: DocumentAccessLevelEnum.VIEWER,
        grantedByMembershipId: creatorMembershipId,
        isDeleted: true,
        deletedAt: new Date('2026-11-20T00:00:00.000Z'),
      } as DocumentPermissionEntity & { deletedAt: Date | null };

      permissionRepo.findOne.mockResolvedValueOnce(softDeletedGrant);

      const result = await service.grantOrUpdatePermission({
        document: doc,
        actorMembership: makeMembership({ id: creatorMembershipId }),
        targetMembership: makeMembership({ id: targetMembershipId }),
        accessLevel: DocumentAccessLevelEnum.EDITOR,
        hasOrgManagePermission: true,
      });

      expect(result.id).toBe(softDeletedGrant.id);
      expect(result.isDeleted).toBe(false);
      expect(result.accessLevel).toBe(DocumentAccessLevelEnum.EDITOR);
      expect(
        (result as unknown as { deletedAt: Date | null }).deletedAt,
      ).toBeNull();
    });

    it('soft-deletes an active permission on revokePermission and throws NotFoundException when missing', async () => {
      const doc = makeDocument();
      const activeGrant = {
        id: 'd2222222-2222-4222-8222-222222222222',
        documentId: docId,
        organisationMembershipId: targetMembershipId,
        accessLevel: DocumentAccessLevelEnum.VIEWER,
        isDeleted: false,
      } as DocumentPermissionEntity;

      permissionRepo.findOne.mockResolvedValueOnce(activeGrant);

      const res = await service.revokePermission({
        document: doc,
        targetMembershipId,
        actorMembership: makeMembership({ id: creatorMembershipId }),
        hasOrgManagePermission: true,
      });

      expect(res).toEqual({ revoked: true });
      expect(activeGrant.isDeleted).toBe(true);
      expect(permissionRepo.save).toHaveBeenCalledWith(activeGrant);

      permissionRepo.findOne.mockResolvedValueOnce(null);
      await expect(
        service.revokePermission({
          document: doc,
          targetMembershipId,
          actorMembership: makeMembership({ id: creatorMembershipId }),
          hasOrgManagePermission: true,
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
