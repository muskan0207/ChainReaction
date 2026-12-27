import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { StructuredLoggerService } from './structured-logger.service';

@Catch()
export class GlobalHttpExceptionFilter implements ExceptionFilter {
  constructor(private readonly logger: StructuredLoggerService) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message: string | string[] = 'An unexpected server error occurred.';
    let code = 'INTERNAL_ERROR';
    let details: Record<string, unknown> | undefined;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') {
        message = body;
      } else if (body && typeof body === 'object') {
        const obj = body as Record<string, unknown>;
        message = (obj.message as string | string[]) ?? exception.message;
        code = typeof obj.code === 'string' ? obj.code : exception.name;
        if (obj.details && typeof obj.details === 'object') {
          details = obj.details as Record<string, unknown>;
        }
      }
    } else if (
      typeof exception === 'object' &&
      exception !== null &&
      'code' in exception &&
      typeof (exception as { code?: unknown }).code === 'string'
    ) {
      // Translate known Prisma error codes without exposing internal schema details
      const prismaCode = (exception as { code: string }).code;
      if (prismaCode === 'P2002') {
        status = HttpStatus.CONFLICT;
        code = 'UNIQUE_CONFLICT';
        message = 'A record with the same unique identifier already exists.';
      } else if (prismaCode === 'P2025') {
        status = HttpStatus.NOT_FOUND;
        code = 'NOT_FOUND';
        message = 'The requested resource could not be found.';
      }
    }

    const safePath = (request.path || request.url || '').split('?')[0];

    if (status >= 500) {
      this.logger.error(
        `${request.method} ${safePath} -> ${status}`,
        exception instanceof Error ? exception.stack : undefined,
        'GlobalHttpExceptionFilter'
      );
    }

    response.status(status).json({
      statusCode: status,
      code,
      message,
      ...(details ? { details } : {}),
      path: safePath,
      timestamp: new Date().toISOString(),
    });
  }
}
