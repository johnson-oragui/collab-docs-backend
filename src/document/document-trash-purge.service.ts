import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, IsNull, Not } from 'typeorm';
import { uuidv7 } from 'uuidv7';

import { RELEASE_LOCK_LUA } from '@/email/email.constants';
import {
  CustomCronExpression,
  NOTIFICATION_REDIS_CLIENT,
} from '@/notification/notification.constants';
import type { INotificationRedisLockClient } from '@/notification/notification.interface';
import { DocumentPermissionEntity } from '@/document-permissions/document-permission.entity';
import { OrganisationEntity } from '@/organisations/organisations.entity';
import { DocumentEntity } from './document.entity';
import { DocumentCommentEntity } from '@/document-comment/document-comment.entity';
import { IPurgeExpiredTrashResult } from './document.interface';

const DEFAULT_TRASH_RETENTION_DAYS = 10;
const MIN_TRASH_RETENTION_DAYS = 1;
const MAX_TRASH_RETENTION_DAYS = 30;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

@Injectable()
export class DocumentTrashPurgeService {
  private readonly logger = new Logger(DocumentTrashPurgeService.name);
  private static readonly BATCH_SIZE = 100;
  private static readonly LOCK_KEY = 'lock:documents:purge-expired-trash';
  private static readonly LOCK_TTL_MS = 120_000;
  private isRunning = false;

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @Optional()
    @Inject(NOTIFICATION_REDIS_CLIENT)
    private readonly redis?: INotificationRedisLockClient,
  ) {}

  @Cron(CustomCronExpression.EVERY_12_HOURS, {
    name: 'purgeExpiredDocumentTrash',
  })
  async handleExpiredTrashCron(): Promise<void> {
    if (this.isRunning) {
      this.logger.warn(
        'Skipping expired document trash purge because a previous execution is still in progress',
      );
      return;
    }

    this.isRunning = true;
    try {
      const summary = await this.purgeExpiredTrash();
      if (
        !summary.skippedDueToLock &&
        (summary.purgedCount > 0 || summary.skippedCount > 0)
      ) {
        this.logger.log(
          `Expired document trash purge finished: scanned=${summary.scannedCount}, purged=${summary.purgedCount}, skipped=${summary.skippedCount}`,
        );
      }
    } catch (error) {
      this.logger.error(
        'Unhandled error during expired document trash purge',
        error instanceof Error ? error.stack : String(error),
      );
    } finally {
      this.isRunning = false;
    }
  }

  async purgeExpiredTrash(
    now: Date = new Date(),
  ): Promise<IPurgeExpiredTrashResult> {
    const lockToken = uuidv7();
    const lockAcquired = await this.acquireLock(lockToken);

    if (!lockAcquired) {
      this.logger.debug(
        `Skipped expired document trash purge; lock "${DocumentTrashPurgeService.LOCK_KEY}" is already held`,
      );
      return {
        skippedDueToLock: true,
        scannedCount: 0,
        purgedCount: 0,
        skippedCount: 0,
      };
    }

    try {
      const retentionByOrg = await this.loadRetentionDaysByOrganisation();
      let scannedCount = 0;
      let purgedCount = 0;
      let skippedCount = 0;
      let lastProcessedId: string | null = null;

      while (true) {
        const qb = this.dataSource
          .getRepository(DocumentEntity)
          .createQueryBuilder('doc')
          .select([
            'doc.id',
            'doc.organisationId',
            'doc.isDeleted',
            'doc.deletedAt',
          ])
          .where('doc.isDeleted = :isDeleted', { isDeleted: true })
          .andWhere('doc.deletedAt IS NOT NULL')
          .orderBy('doc.deletedAt', 'ASC')
          .addOrderBy('doc.id', 'ASC')
          .take(DocumentTrashPurgeService.BATCH_SIZE);

        if (lastProcessedId) {
          qb.andWhere('doc.id != :lastProcessedId', { lastProcessedId });
        }

        const candidateBatch = await qb.getMany();
        if (candidateBatch.length === 0) {
          break;
        }

        scannedCount += candidateBatch.length;
        let batchMutated = false;

        for (const candidate of candidateBatch) {
          lastProcessedId = candidate.id;
          const retentionDays =
            retentionByOrg.get(candidate.organisationId) ??
            DEFAULT_TRASH_RETENTION_DAYS;

          if (!this.isExpired(candidate.deletedAt, retentionDays, now)) {
            skippedCount += 1;
            continue;
          }

          const outcome = await this.purgeDocumentIfExpired(
            candidate.id,
            retentionDays,
            now,
          );
          if (outcome === 'purged') {
            purgedCount += 1;
            batchMutated = true;
          } else {
            skippedCount += 1;
          }
        }

        if (
          candidateBatch.length < DocumentTrashPurgeService.BATCH_SIZE &&
          !batchMutated
        ) {
          break;
        }
      }

      return {
        skippedDueToLock: false,
        scannedCount,
        purgedCount,
        skippedCount,
      };
    } finally {
      await this.releaseLock(lockToken);
    }
  }

  private async loadRetentionDaysByOrganisation() {
    const map = new Map<string, number>();
    const orgs = await this.dataSource.getRepository(OrganisationEntity).find({
      select: {
        id: true,
        documentTrashRetentionDays: true,
      },
    });

    for (const org of orgs as Array<{
      id: string;
      documentTrashRetentionDays?: number | null;
    }>) {
      map.set(
        org.id,
        this.normalizeRetentionDays(org.documentTrashRetentionDays),
      );
    }

    return map;
  }

  private normalizeRetentionDays(rawDays: number | null | undefined): number {
    if (typeof rawDays !== 'number' || Number.isNaN(rawDays)) {
      return DEFAULT_TRASH_RETENTION_DAYS;
    }
    return Math.min(
      MAX_TRASH_RETENTION_DAYS,
      Math.max(MIN_TRASH_RETENTION_DAYS, Math.floor(rawDays)),
    );
  }

  private isExpired(
    deletedAt: Date | null,
    retentionDays: number,
    now: Date,
  ): boolean {
    if (!deletedAt) {
      return false;
    }
    const deadlineMs =
      new Date(deletedAt).getTime() + retentionDays * MS_PER_DAY;
    return now.getTime() >= deadlineMs;
  }

  private async purgeDocumentIfExpired(
    documentId: string,
    retentionDays: number,
    now: Date,
  ): Promise<'purged' | 'skipped'> {
    return await this.dataSource.transaction(async (entityManager) => {
      const docRepo = entityManager.getRepository(DocumentEntity);

      const doc = await docRepo.findOne({
        where: { id: documentId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!doc || !doc.isDeleted || !doc.deletedAt) {
        return 'skipped';
      }

      if (!this.isExpired(doc.deletedAt, retentionDays, now)) {
        return 'skipped';
      }

      await entityManager
        .createQueryBuilder()
        .delete()
        .from(DocumentPermissionEntity)
        .where('"document_id" = :documentId', { documentId: doc.id })
        .execute();

      await entityManager
        .createQueryBuilder()
        .delete()
        .from(DocumentCommentEntity)
        .where('"document_id" = :documentId', { documentId: doc.id })
        .execute();

      await docRepo.delete({ id: doc.id });

      return 'purged';
    });
  }

  private async acquireLock(token: string): Promise<boolean> {
    if (!this.redis) {
      return true;
    }

    const result = await this.redis.set(
      DocumentTrashPurgeService.LOCK_KEY,
      token,
      'PX',
      DocumentTrashPurgeService.LOCK_TTL_MS,
      'NX',
    );
    return result === 'OK';
  }

  private async releaseLock(token: string): Promise<void> {
    if (!this.redis) {
      return;
    }

    try {
      if (typeof this.redis.eval === 'function') {
        await this.redis.eval(
          RELEASE_LOCK_LUA,
          1,
          DocumentTrashPurgeService.LOCK_KEY,
          token,
        );
        return;
      }

      const currentValue = await this.redis.get(
        DocumentTrashPurgeService.LOCK_KEY,
      );
      if (currentValue === token) {
        await this.redis.del(DocumentTrashPurgeService.LOCK_KEY);
      }
    } catch (error) {
      this.logger.warn(
        `Failed to release Redis lock "${DocumentTrashPurgeService.LOCK_KEY}": ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}
