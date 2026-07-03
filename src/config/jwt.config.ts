import { registerAs } from '@nestjs/config';

interface JWTCofig {
  jwtAccessSecret: string;
  jwtAccessExpiresIn: string;
  jwtRefreshSecret: string;
  jwtRefreshExpiresIn: string;
  saltRounds: number;
}

export default registerAs(
  'jwt',
  (): JWTCofig => ({
    jwtAccessSecret: process.env.JWT_ACCESS_SECRET || '',
    jwtAccessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
    jwtRefreshSecret: process.env.JWT_REFRESH_SECRET || '',
    jwtRefreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
    saltRounds: parseInt(process.env.SALT_ROUNDS ?? '10') || 10,
  }),
);
