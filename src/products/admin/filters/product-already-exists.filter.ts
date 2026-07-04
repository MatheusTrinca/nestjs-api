import { ArgumentsHost, Catch, ExceptionFilter } from '@nestjs/common';
import { ProductSlugAlreadyExistsError } from '../errors';
import { Response } from 'express';

@Catch(ProductSlugAlreadyExistsError)
export class ProductAlreadyExistsErrorFilter implements ExceptionFilter {
  catch(exception: any, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const status = 409; // Conflict

    const isDev = process.env.NODE_ENV === 'development';

    response.status(status).json({
      statusCode: status,
      message: exception.message,
      ...(isDev && { stack: exception.stack }),
    });
  }
}
