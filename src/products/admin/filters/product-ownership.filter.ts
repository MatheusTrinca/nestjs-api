import { ArgumentsHost, Catch, ExceptionFilter } from '@nestjs/common';
import { ProductOwnershipError } from '../errors';
import { Response } from 'express';

@Catch(ProductOwnershipError)
export class ProductOwnershipFilter implements ExceptionFilter {
  catch(exception: ProductOwnershipError, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    response.status(403).json({
      statusCode: 403,
      message: exception.message,
    });
  }
}
