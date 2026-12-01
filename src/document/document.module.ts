import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DocumentEntity } from './document.entity';
import { DocumentAccessService } from './document-access.service';
import { DocumentLifecycleService } from './document-lifecycle-service';
import { DocumentPermissionModule } from '@/document-permissions/document-permission.module';
import { DocumentService } from './document.service';
import { DocumentController } from './document.controller';
import { DocumentTrashPurgeService } from './document-trash-purge.service';
import { RedisService } from '@/redis/redis.service';
import { NOTIFICATION_REDIS_CLIENT } from '@/notification/notification.constants';
import { INotificationRedisLockClient } from '@/notification/notification.interface';

@Module({
  imports: [
    TypeOrmModule.forFeature([DocumentEntity]),
    DocumentPermissionModule,
  ],
  providers: [
    DocumentAccessService,
    DocumentLifecycleService,
    DocumentService,
    {
      provide: NOTIFICATION_REDIS_CLIENT,
      inject: [RedisService],
      useFactory: (appRedis: RedisService): INotificationRedisLockClient => {
        const getClient = () => appRedis.getClient();

        return {
          set: async (key, value, expiryMode, timeMs, setMode) => {
            const client = getClient() as unknown as {
              set: (
                k: string,
                v: string,
                opts?: { PX?: number; NX?: boolean },
              ) => Promise<string | null>;
            };
            const options: { PX?: number; NX?: boolean } = {};
            if (expiryMode === 'PX') {
              options.PX = timeMs;
            }
            if (setMode === 'NX') {
              options.NX = true;
            }
            return await client.set(key, value, options);
          },
          get: async (key) => {
            return await getClient().get(key);
          },
          del: async (key) => {
            return await getClient().del(key);
          },
          eval: async (script, numKeys, ...args) => {
            const client = getClient() as unknown as {
              eval?: (
                s: string,
                opts: { keys: string[]; arguments: string[] },
              ) => Promise<unknown>;
              sendCommand?: (cmd: string[]) => Promise<unknown>;
            };

            const keys = args.slice(0, numKeys);
            const argv = args.slice(numKeys);

            if (typeof client.eval === 'function') {
              return await client.eval(script, { keys, arguments: argv });
            }

            if (typeof client.sendCommand === 'function') {
              return await client.sendCommand([
                'EVAL',
                script,
                String(numKeys),
                ...keys,
                ...argv,
              ]);
            }

            throw new Error('Redis client does not support EVAL');
          },
        };
      },
    },
    DocumentTrashPurgeService,
  ],
  controllers: [DocumentController],
  exports: [DocumentTrashPurgeService],
})
export class DocumentModule {}
