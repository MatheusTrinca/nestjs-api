import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { AuthService } from './auth.service';
import { UsersService } from 'src/users/users.service';
import jwtConfig from 'src/config/jwt.config';
import { InvalidCredentialError, InvalidRefreshTokenError } from './errors';
import { Role } from 'generated/prisma/enums';

jest.mock('bcrypt');

const mockUser = {
  id: '1',
  email: 'a@a.com',
  password: 'hashed-password',
  role: Role.CUSTOMER,
  hashedRefreshToken: 'hashed-refresh-token',
  createdAt: new Date(),
  updatedAt: new Date(),
};

const usersServiceMock = {
  create: jest.fn(),
  findByEmail: jest.fn(),
  findById: jest.fn(),
  updateHashedRefreshToken: jest.fn(),
};

const jwtServiceMock = {
  signAsync: jest.fn(),
};

const jwtConfigMock = {
  jwtAccessSecret: 'access-secret',
  jwtAccessExpiresIn: '15m',
  jwtRefreshSecret: 'refresh-secret',
  jwtRefreshExpiresIn: '7d',
  saltRounds: 10,
};

describe('AuthService', () => {
  let service: AuthService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UsersService, useValue: usersServiceMock },
        { provide: JwtService, useValue: jwtServiceMock },
        { provide: jwtConfig.KEY, useValue: jwtConfigMock },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
    jest.clearAllMocks();

    jwtServiceMock.signAsync.mockImplementation((_payload, options) =>
      Promise.resolve(
        options.secret === jwtConfigMock.jwtAccessSecret
          ? 'access-token'
          : 'refresh-token',
      ),
    );
    (bcrypt.hash as jest.Mock).mockResolvedValue('hashed-value');
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('register', () => {
    it('should hash the password, create the user and issue tokens', async () => {
      usersServiceMock.create.mockResolvedValue(mockUser);

      const result = await service.register('a@a.com', 'password123');

      expect(bcrypt.hash).toHaveBeenCalledWith(
        'password123',
        jwtConfigMock.saltRounds,
      );
      expect(usersServiceMock.create).toHaveBeenCalledWith({
        email: 'a@a.com',
        password: 'hashed-value',
      });
      expect(usersServiceMock.updateHashedRefreshToken).toHaveBeenCalledWith(
        mockUser.id,
        'hashed-value',
      );
      expect(result).toEqual({
        accessToken: 'access-token',
        refreshToken: 'refresh-token',
      });
    });
  });

  describe('validateUser', () => {
    it('should throw InvalidCredentialError when user does not exist', async () => {
      usersServiceMock.findByEmail.mockResolvedValue(null);

      await expect(
        service.validateUser('missing@a.com', 'password123'),
      ).rejects.toThrow(InvalidCredentialError);
    });

    it('should throw InvalidCredentialError when password does not match', async () => {
      usersServiceMock.findByEmail.mockResolvedValue(mockUser);
      (bcrypt.compare as jest.Mock).mockResolvedValue(false);

      await expect(
        service.validateUser(mockUser.email, 'wrong-password'),
      ).rejects.toThrow(InvalidCredentialError);
    });

    it('should return the user when credentials are valid', async () => {
      usersServiceMock.findByEmail.mockResolvedValue(mockUser);
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);

      const result = await service.validateUser(mockUser.email, 'password123');

      expect(bcrypt.compare).toHaveBeenCalledWith(
        'password123',
        mockUser.password,
      );
      expect(result).toEqual(mockUser);
    });
  });

  describe('login', () => {
    it('should issue a new pair of tokens', async () => {
      const result = await service.login(
        mockUser.id,
        mockUser.email,
        mockUser.role,
      );

      expect(usersServiceMock.updateHashedRefreshToken).toHaveBeenCalledWith(
        mockUser.id,
        'hashed-value',
      );
      expect(result).toEqual({
        accessToken: 'access-token',
        refreshToken: 'refresh-token',
      });
    });
  });

  describe('refreshTokens', () => {
    it('should throw InvalidRefreshTokenError when user does not exist', async () => {
      usersServiceMock.findById.mockResolvedValue(null);

      await expect(
        service.refreshTokens(mockUser.id, 'some-refresh-token'),
      ).rejects.toThrow(InvalidRefreshTokenError);
    });

    it('should throw InvalidRefreshTokenError when hash does not match', async () => {
      usersServiceMock.findById.mockResolvedValue(mockUser);
      (bcrypt.compare as jest.Mock).mockResolvedValue(false);

      await expect(
        service.refreshTokens(mockUser.id, 'stale-refresh-token'),
      ).rejects.toThrow(InvalidRefreshTokenError);
    });

    it('should rotate the refresh token and issue a new pair when valid', async () => {
      usersServiceMock.findById.mockResolvedValue(mockUser);
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);

      const result = await service.refreshTokens(
        mockUser.id,
        'current-refresh-token',
      );

      expect(bcrypt.compare).toHaveBeenCalledWith(
        'current-refresh-token',
        mockUser.hashedRefreshToken,
      );
      expect(usersServiceMock.updateHashedRefreshToken).toHaveBeenCalledWith(
        mockUser.id,
        'hashed-value',
      );
      expect(result).toEqual({
        accessToken: 'access-token',
        refreshToken: 'refresh-token',
      });
    });
  });

  describe('logout', () => {
    it('should clear the hashed refresh token', async () => {
      await service.logout(mockUser.id);

      expect(usersServiceMock.updateHashedRefreshToken).toHaveBeenCalledWith(
        mockUser.id,
        null,
      );
    });
  });
});
