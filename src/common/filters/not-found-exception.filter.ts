import { ArgumentsHost, Catch, ExceptionFilter } from '@nestjs/common';
import { NotFoundError } from '../errors';
import { Response } from 'express';

@Catch(NotFoundError)
export class NotFoundErrorFilter implements ExceptionFilter {
  catch(exception: NotFoundError, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    const isDev = process.env.NODE_ENV === 'development';

    const stack =
      isDev && exception instanceof Error ? exception.stack : undefined;

    response.status(404).json({
      statusCode: 404,
      message: exception.message,
      ...(stack && { stack }),
    });
  }
}
