import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';

export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail: string;
  instance: string;
  code?: string;
  correlationId: string;
  timestamp: string;
  invalidParams?: unknown;
}

@Catch()
export class GlobalHttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalHttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const correlationId =
      (request.headers['x-correlation-id'] as string) || uuidv4();
    response.setHeader('X-Correlation-ID', correlationId);

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let title = 'Internal Server Error';
    let detail = 'An unexpected error occurred while processing the request.';
    let code = 'INTERNAL_ERROR';
    let invalidParams: unknown = undefined;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const res = exception.getResponse();

      if (typeof res === 'string') {
        detail = res;
      } else if (typeof res === 'object' && res !== null) {
        const resObj = res as Record<string, unknown>;
        detail = (resObj.message as string) || exception.message;
        code = (resObj.error as string) || 'HTTP_EXCEPTION';
        if (Array.isArray(resObj.message)) {
          invalidParams = resObj.message;
          detail = 'One or more request parameters failed validation.';
        }
      }

      switch (status) {
        case HttpStatus.BAD_REQUEST:
          title = 'Bad Request';
          code = 'BAD_REQUEST';
          break;
        case HttpStatus.UNAUTHORIZED:
          title = 'Unauthorized';
          code = 'UNAUTHORIZED';
          break;
        case HttpStatus.FORBIDDEN:
          title = 'Forbidden';
          code = 'FORBIDDEN';
          break;
        case HttpStatus.NOT_FOUND:
          title = 'Not Found';
          code = 'RESOURCE_NOT_FOUND';
          break;
        case HttpStatus.CONFLICT:
          title = 'Conflict';
          code = 'CONCURRENT_REQUEST_CONFLICT';
          break;
        case HttpStatus.UNPROCESSABLE_ENTITY:
          title = 'Unprocessable Entity';
          code = 'UNPROCESSABLE_ENTITY';
          break;
      }
    } else if (exception instanceof Error) {
      detail = exception.message;
      this.logger.error(`Unhandled Exception: ${exception.message}`, exception.stack);
    }

    const problem: ProblemDetails = {
      type: `https://errors.hspayments.com/${code}`,
      title,
      status,
      detail,
      instance: request.url,
      code,
      correlationId,
      timestamp: new Date().toISOString(),
      ...(invalidParams ? { invalidParams } : {}),
    };

    response.status(status).json(problem);
  }
}
