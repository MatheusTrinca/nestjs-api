export class InvalidCredentialError extends Error {
  constructor() {
    super('Invalid email or password');
  }
}

export class InvalidRefreshTokenError extends Error {
  constructor() {
    super('Invalid or expired refresh token');
  }
}
