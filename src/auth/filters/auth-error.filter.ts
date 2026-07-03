import { ArgumentsHost, Catch, ExceptionFilter } from '@nestjs/common';
import { InvalidCredentialError, InvalidRefreshTokenError } from '../errors';
import { Response } from 'express';
import { UserAlreadyExistsError } from 'src/users/errors';

@Catch(InvalidCredentialError, InvalidRefreshTokenError, UserAlreadyExistsError)
export class AuthErrorFilter implements ExceptionFilter {
  catch(
    exception:
      | InvalidCredentialError
      | InvalidRefreshTokenError
      | UserAlreadyExistsError,
    host: ArgumentsHost,
  ) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    response.status(401).json({
      statusCode: 401,
      message: exception.message,
    });
  }
}
