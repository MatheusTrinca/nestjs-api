import { Inject, Injectable } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { JwtService, JwtSignOptions } from '@nestjs/jwt';
import jwtConfig from 'src/config/jwt.config';
import { UsersService } from 'src/users/users.service';
import * as bcrypt from 'bcrypt';
import { InvalidCredentialError, InvalidRefreshTokenError } from './errors';
import { Role } from 'generated/prisma/enums';

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    @Inject(jwtConfig.KEY)
    private readonly jwtConfiguration: ConfigType<typeof jwtConfig>,
  ) {}

  async register(email: string, password: string) {
    const hashedPassword = await bcrypt.hash(
      password,
      this.jwtConfiguration.saltRounds,
    );

    const user = await this.usersService.create({
      email,
      password: hashedPassword,
    });

    return this.issueTokens(user.id, user.email, user.role);
  }

  async validateUser(email: string, password: string) {
    const user = await this.usersService.findByEmail(email);

    if (!user) {
      throw new InvalidCredentialError();
    }

    const passwordMatches = await bcrypt.compare(password, user.password);

    if (!passwordMatches) {
      throw new InvalidCredentialError();
    }

    return user;
  }

  async login(userId: string, email: string, role: Role) {
    return this.issueTokens(userId, email, role);
  }

  async refreshTokens(userId: string, refreshToken: string) {
    const user = await this.usersService.findById(userId);

    if (!user) {
      throw new InvalidRefreshTokenError();
    }

    const refreshTokenMatches = await bcrypt.compare(
      refreshToken,
      user.hashedRefreshToken || '',
    );

    if (!refreshTokenMatches) {
      throw new InvalidRefreshTokenError();
    }

    return this.issueTokens(userId, user.email, user.role);
  }

  logout(userId: string) {
    return this.usersService.updateHashedRefreshToken(userId, null);
  }

  private async issueTokens(userId: string, email: string, role: Role) {
    const payload = {
      sub: userId,
      email,
      role,
    };

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(payload, {
        secret: this.jwtConfiguration.jwtAccessSecret,
        expiresIn: this.jwtConfiguration
          .jwtAccessExpiresIn as JwtSignOptions['expiresIn'],
      }),
      this.jwtService.signAsync(payload, {
        secret: this.jwtConfiguration.jwtRefreshSecret,
        expiresIn: this.jwtConfiguration
          .jwtRefreshExpiresIn as JwtSignOptions['expiresIn'],
      }),
    ]);

    const hashedRefreshToken = await bcrypt.hash(
      refreshToken,
      this.jwtConfiguration.saltRounds,
    );

    await this.usersService.updateHashedRefreshToken(
      userId,
      hashedRefreshToken,
    );

    return { accessToken, refreshToken };
  }
}
