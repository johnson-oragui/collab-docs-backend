import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { GqlContextType, GqlExecutionContext } from '@nestjs/graphql';
import { GraphQLError } from 'graphql';
import { Request as ExRequest, Response as ExResponse } from 'express';

import { logger } from '../logger/logger.wiston';
import { asyncStore } from '../storage/async-storage';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const isGraphQL = host.getType<GqlContextType>() === 'graphql';
    const store = asyncStore.getStore();
    const requestId = store?.requestId;
    try {
      const status =
        exception instanceof HttpException
          ? exception.getStatus()
          : HttpStatus.INTERNAL_SERVER_ERROR;

      const exceptionResponse =
        exception instanceof HttpException ? exception.getResponse() : null;

      const responseObject =
        typeof exceptionResponse === 'object' && exceptionResponse !== null
          ? exceptionResponse
          : {};

      const message =
        typeof exceptionResponse === 'string'
          ? exceptionResponse
          : ((responseObject as { message?: string | string[] })?.message ??
            (status >= 500 ? 'Internal Server Error' : 'Error'));

      let req: ExRequest;
      let response: ExResponse | undefined;

      if (isGraphQL) {
        const gqlContext = GqlExecutionContext.create(host as any).getContext<{
          req: ExRequest;
          res: ExResponse;
        }>();

        req = gqlContext.req ?? {};
        response = gqlContext.res;
      } else {
        const httpContext = host.switchToHttp();

        req = httpContext.getRequest<ExRequest>();
        response = httpContext.getResponse<ExResponse>();
      }

      logger.error(
        `Unhandled exception: ${Array.isArray(message) ? message.join(', ') : message}`,
        {
          path: req?.originalUrl,
          method: req?.method,
          status,
          error:
            exception instanceof Error ? exception.message : String(exception),
          requestId,
        },
      );

      if (requestId) {
        response?.setHeader('x-request-id', requestId);
      }

      if (isGraphQL) {
        console.error(JSON.stringify(exception));
        return new GraphQLError(
          Array.isArray(message) ? message.join(', ') : message,
          {
            extensions: {
              code: this.getGraphQLErrorCode(status),
              statusCode: status,
              success: false,
              requestId,
            },
          },
        );
      }

      const errorResponse = {
        ...responseObject,
        success: false,
        message,
      };

      response?.status(status).json(errorResponse);
    } catch (error) {
      console.error('AllExceptionFilter error: ', error);
      if (isGraphQL) {
        return new GraphQLError('Internal Server Error', {
          extensions: {
            code: this.getGraphQLErrorCode(500),
            statusCode: 500,
            success: false,
            requestId,
          },
        });
      }

      return new Response(
        {
          message: 'Internal Server Error',
          success: false,
        } as unknown as BodyInit,
        {
          status: 500,
        },
      );
    }
  }

  private getGraphQLErrorCode(status: number): string {
    switch (status) {
      case HttpStatus.UNAUTHORIZED:
        return 'UNAUTHENTICATED';

      case HttpStatus.FORBIDDEN:
        return 'FORBIDDEN';

      case HttpStatus.BAD_REQUEST:
        return 'BAD_USER_INPUT';
      case HttpStatus.CONFLICT:
        return 'CONFLICT';
      case HttpStatus.FAILED_DEPENDENCY:
        return 'FAILED_DEPENDENCY';
      case HttpStatus.UNPROCESSABLE_ENTITY:
        return 'UNPROCESSABLE_ENTITY';

      default:
        return status >= 500 ? 'INTERNAL_SERVER_ERROR' : `HTTP_${status}`;
    }
  }
}
