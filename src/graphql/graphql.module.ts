import { Module } from '@nestjs/common';
import { GraphQLModule } from '@nestjs/graphql';
import { ApolloDriver, ApolloDriverConfig } from '@nestjs/apollo';
import type { ApolloServerPlugin } from '@apollo/server';
import type { Request, Response } from 'express';
import { logger } from '@/commons/logger/logger.wiston';

const isProd = process.env.NODE_ENV === 'production';

function serializeError(error: unknown) {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message,
      stack: error.stack,
    };
  }
  return { value: error };
}

const graphqlLoggingPlugin: ApolloServerPlugin<{
  req: Request;
  res: Response;
}> = {
  async requestDidStart(requestContext) {
    const startedAt = Date.now();
    const operationName = requestContext?.request?.operationName || 'anonymous';
    const req = requestContext?.contextValue?.req;
    const requestId =
      req?.headers?.['x-request-id'] || req?.headers?.['x-correlation-id'];

    return {
      async didEncounterErrors(ctx) {
        for (const err of ctx.errors) {
          const ext = err?.extensions as Record<string, unknown> | undefined;
          const statusCode =
            ext?.statusCode ??
            (ext?.originalError as { statusCode?: number } | undefined)
              ?.statusCode ??
            null;

          logger.error('GraphQL execution error', {
            requestId,
            operationName,
            operationType: ctx.operation?.operation ?? null,
            path: err?.path,
            code: ext?.code ?? 'INTERNAL_SERVER_ERROR',
            statusCode,
            message: err?.message,
            originalError: serializeError(err.originalError ?? err),
          });
        }
      },
      async willSendResponse() {
        const durationMs = Date.now() - startedAt;
        if (durationMs >= 1500 || process.env.LOG_GQL_REQUESTS === 'true') {
          logger.info('GraphQL response sent', {
            requestId,
            operationName,
            durationMs,
          });
        }
      },
    };
  },
};

@Module({
  imports: [
    GraphQLModule.forRoot<ApolloDriverConfig>({
      driver: ApolloDriver,
      autoSchemaFile: true,
      sortSchema: true,
      debug: !isProd,
      includeStacktraceInErrorResponses: !isProd,
      plugins: [graphqlLoggingPlugin],
      formatError: (formattedError, error) => {
        const rawExt = (formattedError.extensions ?? {}) as Record<
          string,
          unknown
        >;
        const originalExt = (rawExt.originalError ?? {}) as Record<
          string,
          unknown
        >;
        const statusCode = rawExt.statusCode ?? originalExt.statusCode ?? null;

        logger.error('GraphQL formatted error', {
          code: rawExt.code ?? 'INTERNAL_SERVER_ERROR',
          statusCode,
          path: formattedError.path,
          message: formattedError.message,
          error: serializeError(error),
        });

        if (!isProd) {
          const extensions = formattedError.extensions;
          const { stacktrace, ...restOfExtensions } = extensions ?? {};
          // console.log('++++++++++++++++++++++++++++++++++++++++++++++ ');
          // console.log('stacktrace: ', JSON.stringify(stacktrace));
          // console.log(', error: ', JSON.stringify(error));
          // console.log('++++++++++++++++++++++++++++++++++++++++++++++ ');
          return { ...formattedError, extensions: restOfExtensions };
        }

        const sanitizedExtensions: Record<string, unknown> = {
          code: rawExt.code ?? 'INTERNAL_SERVER_ERROR',
        };

        if (statusCode !== null) {
          sanitizedExtensions.statusCode = statusCode;
        }
        if (rawExt.originalError !== undefined) {
          sanitizedExtensions.originalError = rawExt.originalError;
        }

        return {
          message: formattedError.message,
          locations: formattedError.locations,
          path: formattedError.path,
          extensions: sanitizedExtensions,
        };
      },
      path: 'api/graphql',
      context: ({ req, res }: { req: Request; res: Response }) => ({
        req,
        res,
      }),
    }),
  ],
})
export class AppGraphQLModule {}
