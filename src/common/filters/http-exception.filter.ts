import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Response } from 'express';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    const body =
      exception instanceof HttpException
        ? exception.getResponse()
        : { message: 'Internal server error' };

    const isDev = process.env.NODE_ENV === 'development';
    const stack =
      isDev && exception instanceof Error ? exception.stack : undefined;

    response.status(status).json({
      statusCode: status,
      ...(typeof body === 'string' ? { message: body } : body),
      ...(stack && { stack }),
    });
  }
}
