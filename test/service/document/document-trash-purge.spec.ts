import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { RELEASE_LOCK_LUA } from '@/email/email.constants';
import { NOTIFICATION_REDIS_CLIENT } from '@/notification/notification.constants';
import type { INotificationRedisLockClient } from '@/notification/notification.interface';

import { OrganisationEntity } from '@/organisations/organisations.entity';
import { DocumentTrashPurgeService } from '@/document/document-trash-purge.service';
import { DocumentEntity } from '@/document/document.entity';
import { DocumentPermissionEntity } from '@/document-permissions/document-permission.entity';
import { DocumentCommentEntity } from '@/document-comment/document-comment.entity';

const DAY_MS = 24 * 60 * 60 * 1000;

interface MockQueryBuilder {
  select: jest.Mock;
  where: jest.Mock;
  andWhere: jest.Mock;
  orderBy: jest.Mock;
  addOrderBy: jest.Mock;
  take: jest.Mock;
  getMany: jest.Mock;
  delete: jest.Mock;
  from: jest.Mock;
  execute: jest.Mock;
}

describe('DocumentTrashPurgeService (Unit)', () => {
  let service: DocumentTrashPurgeService;
  let dataSource: {
    getRepository: jest.Mock;
    transaction: jest.Mock;
  };
  let redis: jest.Mocked<INotificationRedisLockClient>;

  let docFindQb: MockQueryBuilder;
  let docRepo: {
    createQueryBuilder: jest.Mock;
    findOne: jest.Mock;
    delete: jest.Mock;
  };
  let orgRepo: { find: jest.Mock };
  let txDocRepo: { findOne: jest.Mock; delete: jest.Mock };
  let txDeleteQb: MockQueryBuilder;
  let txManager: { getRepository: jest.Mock; createQueryBuilder: jest.Mock };

  const orgDefaultId = '11111111-1111-4111-8111-111111111111';
  const orgShortId = '22222222-2222-4222-8222-222222222222';
  const orgLongId = '33333333-3333-4333-8333-333333333333';
  const orgClampedLowId = '44444444-4444-4444-8444-444444444444';
  const orgClampedHighId = '55555555-5555-4555-8555-555555555555';

  function createQb(getManyResult: unknown[] = []): MockQueryBuilder {
    const qb: MockQueryBuilder = {
      select: jest.fn(),
      where: jest.fn(),
      andWhere: jest.fn(),
      orderBy: jest.fn(),
      addOrderBy: jest.fn(),
      take: jest.fn(),
      getMany: jest.fn().mockResolvedValue(getManyResult),
      delete: jest.fn(),
      from: jest.fn(),
      execute: jest.fn().mockResolvedValue({ affected: 1 }),
    };

    qb.select.mockReturnValue(qb);
    qb.where.mockReturnValue(qb);
    qb.andWhere.mockReturnValue(qb);
    qb.orderBy.mockReturnValue(qb);
    qb.addOrderBy.mockReturnValue(qb);
    qb.take.mockReturnValue(qb);
    qb.delete.mockReturnValue(qb);
    qb.from.mockReturnValue(qb);

    return qb;
  }

  function makeTrashedDoc(overrides: {
    id: string;
    organisationId: string;
    deletedAt: Date | null;
    isDeleted?: boolean;
  }): DocumentEntity {
    return {
      id: overrides.id,
      organisationId: overrides.organisationId,
      isDeleted: overrides.isDeleted ?? true,
      deletedAt: overrides.deletedAt,
    } as DocumentEntity;
  }

  beforeEach(async () => {
    docFindQb = createQb([]);
    txDeleteQb = createQb([]);

    docRepo = {
      createQueryBuilder: jest.fn().mockReturnValue(docFindQb),
      findOne: jest.fn(),
      delete: jest.fn().mockResolvedValue({ affected: 1 }),
    };

    orgRepo = {
      find: jest.fn().mockResolvedValue([
        { id: orgDefaultId, documentTrashRetentionDays: undefined },
        { id: orgShortId, documentTrashRetentionDays: 3 },
        { id: orgLongId, documentTrashRetentionDays: 20 },
        { id: orgClampedLowId, documentTrashRetentionDays: 0 },
        { id: orgClampedHighId, documentTrashRetentionDays: 90 },
      ]),
    };

    txDocRepo = {
      findOne: jest.fn(),
      delete: jest.fn().mockResolvedValue({ affected: 1 }),
    };

    txManager = {
      getRepository: jest.fn((entity) => {
        if (entity === DocumentEntity) {
          return txDocRepo;
        }
        return {};
      }),
      createQueryBuilder: jest.fn().mockReturnValue(txDeleteQb),
    };

    dataSource = {
      getRepository: jest.fn((entity) => {
        if (entity === DocumentEntity) {
          return docRepo;
        }
        if (entity === OrganisationEntity) {
          return orgRepo;
        }
        return {};
      }),
      transaction: jest.fn(
        async (cb: (em: typeof txManager) => Promise<unknown>) => cb(txManager),
      ),
    };

    redis = {
      set: jest.fn().mockResolvedValue('OK'),
      get: jest.fn().mockResolvedValue(null),
      del: jest.fn().mockResolvedValue(1),
      eval: jest.fn().mockResolvedValue(1),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        DocumentTrashPurgeService,
        {
          provide: getDataSourceToken(),
          useValue: dataSource,
        },
        {
          provide: NOTIFICATION_REDIS_CLIENT,
          useValue: redis,
        },
      ],
    }).compile();

    service = moduleRef.get(DocumentTrashPurgeService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('Redis lock and release', () => {
    it('skips purge when lock is already held and does not call transaction or release lua', async () => {
      redis.set.mockResolvedValueOnce(null);

      const result = await service.purgeExpiredTrash(
        new Date('2026-12-01T00:00:00.000Z'),
      );

      expect(result).toEqual({
        skippedDueToLock: true,
        scannedCount: 0,
        purgedCount: 0,
        skippedCount: 0,
      });
      expect(dataSource.transaction).not.toHaveBeenCalled();
      expect(redis.eval).not.toHaveBeenCalled();
    });

    it('acquires NX PX lock with matching token and releases via RELEASE_LOCK_LUA in finally', async () => {
      docFindQb.getMany.mockResolvedValueOnce([]);

      await service.purgeExpiredTrash(new Date('2026-12-01T00:00:00.000Z'));

      expect(redis.set).toHaveBeenCalledWith(
        'lock:documents:purge-expired-trash',
        expect.any(String),
        'PX',
        120_000,
        'NX',
      );
      const token = redis.set.mock.calls[0][1];

      expect(redis.eval).toHaveBeenCalledWith(
        RELEASE_LOCK_LUA,
        1,
        'lock:documents:purge-expired-trash',
        token,
      );
    });
  });

  describe('Retention window calculation (default 10, min 1, max 30)', () => {
    it('purges only documents whose deletedAt has reached retentionDays (default 10, clamped 1..30)', async () => {
      const now = new Date('2026-12-01T12:00:00.000Z');

      const docDefaultExpired = makeTrashedDoc({
        id: 'aaaaaaaa-aaaa-7aaa-8aaa-aaaaaaaaaaa1',
        organisationId: orgDefaultId, // default 10 days means expired at 10d
        deletedAt: new Date(now.getTime() - 10 * DAY_MS),
      });
      const docDefaultFresh = makeTrashedDoc({
        id: 'aaaaaaaa-aaaa-7aaa-8aaa-aaaaaaaaaaa2',
        organisationId: orgDefaultId, // default 10 days means not expired at 9d
        deletedAt: new Date(now.getTime() - 9 * DAY_MS),
      });
      const docShortExpired = makeTrashedDoc({
        id: 'aaaaaaaa-aaaa-7aaa-8aaa-aaaaaaaaaaa3',
        organisationId: orgShortId, // 3 days means expired at 4d
        deletedAt: new Date(now.getTime() - 4 * DAY_MS),
      });
      const docLongNotExpired = makeTrashedDoc({
        id: 'aaaaaaaa-aaaa-7aaa-8aaa-aaaaaaaaaaa4',
        organisationId: orgLongId, // 20 days means not expired at 15d
        deletedAt: new Date(now.getTime() - 15 * DAY_MS),
      });
      const docClampedLowExpired = makeTrashedDoc({
        id: 'aaaaaaaa-aaaa-7aaa-8aaa-aaaaaaaaaaa5',
        organisationId: orgClampedLowId, // 0 clamped to min 1 day means expired at 2d
        deletedAt: new Date(now.getTime() - 2 * DAY_MS),
      });
      const docClampedHighNotExpired = makeTrashedDoc({
        id: 'aaaaaaaa-aaaa-7aaa-8aaa-aaaaaaaaaaa6',
        organisationId: orgClampedHighId, // 90 clamped to max 30 days means not expired at 40d? wait 25d is not expired
        deletedAt: new Date(now.getTime() - 25 * DAY_MS),
      });

      const allDocs = [
        docDefaultExpired,
        docDefaultFresh,
        docShortExpired,
        docLongNotExpired,
        docClampedLowExpired,
        docClampedHighNotExpired,
      ];

      docFindQb.getMany
        .mockResolvedValueOnce(allDocs)
        .mockResolvedValueOnce([]);

      const docsById = new Map(allDocs.map((d) => [d.id, { ...d }]));
      txDocRepo.findOne.mockImplementation(
        async ({ where }: { where: { id: string } }) =>
          docsById.get(where.id) ?? null,
      );

      const summary = await service.purgeExpiredTrash(now);

      expect(summary).toEqual({
        skippedDueToLock: false,
        scannedCount: 6,
        purgedCount: 3,
        skippedCount: 3,
      });

      expect(txDocRepo.delete).toHaveBeenCalledTimes(3);
      expect(txDocRepo.delete).toHaveBeenCalledWith({
        id: docDefaultExpired.id,
      });
      expect(txDocRepo.delete).toHaveBeenCalledWith({ id: docShortExpired.id });
      expect(txDocRepo.delete).toHaveBeenCalledWith({
        id: docClampedLowExpired.id,
      });
      expect(txDocRepo.delete).not.toHaveBeenCalledWith({
        id: docDefaultFresh.id,
      });
      expect(txDocRepo.delete).not.toHaveBeenCalledWith({
        id: docLongNotExpired.id,
      });
      expect(txDocRepo.delete).not.toHaveBeenCalledWith({
        id: docClampedHighNotExpired.id,
      });
    });
  });

  describe('Transactional child deletion', () => {
    it('deletes DocumentPermissionEntity and DocumentCommentEntity rows before deleting DocumentEntity inside a transaction', async () => {
      const now = new Date('2026-12-01T12:00:00.000Z');
      const expiredDoc = makeTrashedDoc({
        id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
        organisationId: orgDefaultId,
        deletedAt: new Date(now.getTime() - 12 * DAY_MS),
      });

      docFindQb.getMany
        .mockResolvedValueOnce([expiredDoc])
        .mockResolvedValueOnce([]);
      txDocRepo.findOne.mockResolvedValueOnce({ ...expiredDoc });

      const callOrder: string[] = [];
      txManager.createQueryBuilder.mockImplementation(() => {
        const qb = createQb();
        qb.from.mockImplementation((target: unknown) => {
          if (target === DocumentPermissionEntity) {
            callOrder.push('delete:permissions');
          } else if (target === DocumentCommentEntity) {
            callOrder.push('delete:comments');
          }
          return qb;
        });
        return qb;
      });
      txDocRepo.delete.mockImplementation(async () => {
        callOrder.push('delete:document');
        return { affected: 1 };
      });

      const result = await service.purgeExpiredTrash(now);

      expect(dataSource.transaction).toHaveBeenCalledTimes(1);
      expect(result.purgedCount).toBe(1);
      expect(callOrder).toEqual([
        'delete:permissions',
        'delete:comments',
        'delete:document',
      ]);
    });
  });

  describe('Re-entrancy guard', () => {
    it('skips overlapping cron invocations while a previous run is still in progress', async () => {
      let resolvePurge!: (value: {
        skippedDueToLock: boolean;
        scannedCount: number;
        purgedCount: number;
        skippedCount: number;
      }) => void;

      const purgeSpy = jest
        .spyOn(service, 'purgeExpiredTrash')
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              resolvePurge = resolve;
            }),
        );

      const firstCron = service.handleExpiredTrashCron();
      await Promise.resolve();

      await service.handleExpiredTrashCron();
      expect(purgeSpy).toHaveBeenCalledTimes(1);

      resolvePurge({
        skippedDueToLock: false,
        scannedCount: 0,
        purgedCount: 0,
        skippedCount: 0,
      });
      await firstCron;

      purgeSpy.mockResolvedValueOnce({
        skippedDueToLock: false,
        scannedCount: 0,
        purgedCount: 0,
        skippedCount: 0,
      });
      await service.handleExpiredTrashCron();
      expect(purgeSpy).toHaveBeenCalledTimes(2);
    });
  });
});
