import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';

import {
  DocumentAccessLevelEnum,
  DocumentStatusEnum,
} from '@/database/database.enums';
import { DocumentAccessService } from '@/document/document-access.service';
import { DocumentPermissionEntity } from '@/document-permissions/document-permission.entity';
import { DocumentEntity } from '@/document/document.entity';
import { DocumentActionEnum } from '@/commons/enums';
import { DatabaseModule } from '@/database/database.module';

describe('DocumentAccessService (Unit)', () => {
  let service: DocumentAccessService;
  let permissionRepo: jest.Mocked<
    Pick<Repository<DocumentPermissionEntity>, 'findOne'>
  >;

  const orgId = '11111111-1111-7111-8111-111111111111';
  const otherOrgId = '99999999-9999-7999-8999-999999999999';
  const creatorMembershipId = '22222222-2222-7222-8222-222222222222';
  const memberMembershipId = '33333333-3333-7333-8333-333333333333';
  const adminMembershipId = '44444444-4444-7444-8444-444444444444';
  const roleAId = '55555555-5555-7555-8555-555555555555';
  const roleBId = '66666666-6666-7666-8666-666666666666';
  const docId = '77777777-7777-7777-8777-777777777777';

  function makeDocument(
    overrides: Partial<DocumentEntity> = {},
  ): DocumentEntity {
    return {
      id: docId,
      organisationId: orgId,
      creatorMembershipId,
      title: 'Architecture Spec',
      content: 'Draft content',
      status: DocumentStatusEnum.PRIVATE,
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
      findOne: jest.fn().mockResolvedValue(null),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        DocumentAccessService,
        {
          provide: getRepositoryToken(DocumentPermissionEntity),
          useValue: permissionRepo,
        },
      ],
      imports: [DatabaseModule],
    }).compile();

    service = moduleRef.get(DocumentAccessService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('Organisation and organisation-level permission guards', () => {
    it('denies access when membership belongs to a different organisation', async () => {
      const doc = makeDocument({ status: DocumentStatusEnum.ACTIVE });
      const res = await service.evaluateAccess({
        document: doc,
        actorMembership: makeMembership({
          id: memberMembershipId,
          organisationId: otherOrgId,
        }),
        action: DocumentActionEnum.READ,
        hasOrgPermission: true,
      });

      expect(res.allowed).toBe(false);
      expect(res.reason).toContain('organisation');
    });

    it('denies access when actor lacks required organisation permission', async () => {
      const doc = makeDocument({ status: DocumentStatusEnum.ACTIVE });
      const res = await service.evaluateAccess({
        document: doc,
        actorMembership: makeMembership({ id: memberMembershipId }),
        action: DocumentActionEnum.READ,
        hasOrgPermission: false,
      });

      expect(res.allowed).toBe(false);
      expect(res.reason).toContain('organisation permission');
    });
  });

  describe('PRIVATE document rules', () => {
    it('allows active creator membership to read and edit a PRIVATE document', async () => {
      const doc = makeDocument({ status: DocumentStatusEnum.PRIVATE });

      const res = await service.evaluateAccess({
        document: doc,
        actorMembership: makeMembership({ id: creatorMembershipId }),
        action: DocumentActionEnum.EDIT,
        hasOrgPermission: true,
        creatorMembershipActive: true,
      });

      expect(res.allowed).toBe(true);
    });

    it('denies non-creator membership even with a DocumentPermission record on a PRIVATE document', async () => {
      permissionRepo.findOne.mockResolvedValue({
        id: '88888888-8888-4888-8888-888888888888',
        documentId: docId,
        organisationMembershipId: memberMembershipId,
        accessLevel: DocumentAccessLevelEnum.MANAGER,
        isDeleted: false,
      } as DocumentPermissionEntity);

      const doc = makeDocument({ status: DocumentStatusEnum.PRIVATE });
      const res = await service.evaluateAccess({
        document: doc,
        actorMembership: makeMembership({ id: memberMembershipId }),
        action: DocumentActionEnum.READ,
        hasOrgPermission: true,
        creatorMembershipActive: true,
      });

      expect(res.allowed).toBe(false);
      expect(res.reason).toContain('creator membership');
    });

    it('restricts PRIVATE document with inactive creator to authorised org admins and blocks removed creator', async () => {
      const doc = makeDocument({ status: DocumentStatusEnum.PRIVATE });

      const adminRes = await service.evaluateAccess({
        document: doc,
        actorMembership: makeMembership({ id: adminMembershipId }),
        action: DocumentActionEnum.READ,
        hasOrgPermission: true,
        isOrgAdmin: true,
        creatorMembershipActive: false,
      });
      expect(adminRes.allowed).toBe(true);

      const nonAdminRes = await service.evaluateAccess({
        document: doc,
        actorMembership: makeMembership({ id: memberMembershipId }),
        action: DocumentActionEnum.READ,
        hasOrgPermission: true,
        isOrgAdmin: false,
        creatorMembershipActive: false,
      });
      expect(nonAdminRes.allowed).toBe(false);

      const removedCreatorRes = await service.evaluateAccess({
        document: doc,
        actorMembership: makeMembership({ id: creatorMembershipId }),
        action: DocumentActionEnum.READ,
        hasOrgPermission: true,
        isOrgAdmin: false,
        creatorMembershipActive: false,
      });
      expect(removedCreatorRes.allowed).toBe(false);
      expect(removedCreatorRes.reason).toContain('no longer active');
    });
  });

  describe('roleId scope matching', () => {
    it('allows access when actor membership roleId matches document roleId and has grant', async () => {
      permissionRepo.findOne.mockResolvedValue({
        id: '88888888-8888-4888-8888-888888888889',
        documentId: docId,
        organisationMembershipId: memberMembershipId,
        accessLevel: DocumentAccessLevelEnum.VIEWER,
        isDeleted: false,
      } as DocumentPermissionEntity);

      const doc = makeDocument({
        status: DocumentStatusEnum.ACTIVE,
        roleId: roleAId,
      });

      const res = await service.evaluateAccess({
        document: doc,
        actorMembership: makeMembership({
          id: memberMembershipId,
          roleId: roleAId,
        }),
        action: DocumentActionEnum.READ,
        hasOrgPermission: true,
      });

      expect(res.allowed).toBe(true);
    });

    it('denies access when actor membership roleId does not match document roleId even with a grant', async () => {
      permissionRepo.findOne.mockResolvedValue({
        id: '88888888-8888-4888-8888-888888888890',
        documentId: docId,
        organisationMembershipId: memberMembershipId,
        accessLevel: DocumentAccessLevelEnum.MANAGER,
        isDeleted: false,
      } as DocumentPermissionEntity);

      const doc = makeDocument({
        status: DocumentStatusEnum.ACTIVE,
        roleId: roleAId,
      });

      const res = await service.evaluateAccess({
        document: doc,
        actorMembership: makeMembership({
          id: memberMembershipId,
          roleId: roleBId,
        }),
        action: DocumentActionEnum.READ,
        hasOrgPermission: true,
      });

      expect(res.allowed).toBe(false);
      expect(res.reason).toContain('role scope');
    });
  });

  describe('DocumentPermission access levels', () => {
    it.each([
      [DocumentAccessLevelEnum.VIEWER, DocumentActionEnum.READ, true],
      [DocumentAccessLevelEnum.VIEWER, DocumentActionEnum.COMMENT, false],
      [DocumentAccessLevelEnum.VIEWER, DocumentActionEnum.EDIT, false],
      [DocumentAccessLevelEnum.COMMENTER, DocumentActionEnum.READ, true],
      [DocumentAccessLevelEnum.COMMENTER, DocumentActionEnum.COMMENT, true],
      [DocumentAccessLevelEnum.COMMENTER, DocumentActionEnum.EDIT, false],
      [DocumentAccessLevelEnum.EDITOR, DocumentActionEnum.EDIT, true],
      [
        DocumentAccessLevelEnum.EDITOR,
        DocumentActionEnum.MANAGE_PERMISSIONS,
        false,
      ],
      [
        DocumentAccessLevelEnum.MANAGER,
        DocumentActionEnum.MANAGE_PERMISSIONS,
        true,
      ],
    ])(
      'level %s for action %s -> allowed=%s',
      async (accessLevel, action, expectedAllowed) => {
        permissionRepo.findOne.mockResolvedValue({
          id: '88888888-8888-4888-8888-888888888891',
          documentId: docId,
          organisationMembershipId: memberMembershipId,
          accessLevel,
          isDeleted: false,
        } as DocumentPermissionEntity);

        const doc = makeDocument({ status: DocumentStatusEnum.ACTIVE });
        const res = await service.evaluateAccess({
          document: doc,
          actorMembership: makeMembership({ id: memberMembershipId }),
          action,
          hasOrgPermission: true,
        });

        expect(res.allowed).toBe(expectedAllowed);
      },
    );
  });

  describe('ARCHIVED and soft-deleted restrictions', () => {
    it('allows reading an ARCHIVED document with grant but throws ForbiddenException on EDIT in assertAccess', async () => {
      permissionRepo.findOne.mockResolvedValue({
        id: '88888888-8888-4888-8888-888888888892',
        documentId: docId,
        organisationMembershipId: memberMembershipId,
        accessLevel: DocumentAccessLevelEnum.MANAGER,
        isDeleted: false,
      } as DocumentPermissionEntity);

      const doc = makeDocument({ status: DocumentStatusEnum.ARCHIVED });

      const readRes = await service.evaluateAccess({
        document: doc,
        actorMembership: makeMembership({ id: memberMembershipId }),
        action: DocumentActionEnum.READ,
        hasOrgPermission: true,
      });
      expect(readRes.allowed).toBe(true);

      await expect(
        service.assertAccess({
          document: doc,
          actorMembership: makeMembership({ id: memberMembershipId }),
          action: DocumentActionEnum.EDIT,
          hasOrgPermission: true,
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('throws NotFoundException in assertAccess when document is soft-deleted for non-restore actions', async () => {
      const doc = makeDocument({
        status: DocumentStatusEnum.ACTIVE,
        isDeleted: true,
        deletedAt: new Date('2026-11-25T00:00:00.000Z'),
      });

      await expect(
        service.assertAccess({
          document: doc,
          actorMembership: makeMembership({ id: memberMembershipId }),
          action: DocumentActionEnum.READ,
          hasOrgPermission: true,
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
