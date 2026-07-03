import { Test, TestingModule } from '@nestjs/testing';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { Role } from 'generated/prisma/enums';

const tokens = { accessToken: 'access-token', refreshToken: 'refresh-token' };

const authServiceMock = {
  register: jest.fn(),
  login: jest.fn(),
  refreshTokens: jest.fn(),
  logout: jest.fn(),
};

describe('AuthController', () => {
  let controller: AuthController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [{ provide: AuthService, useValue: authServiceMock }],
    }).compile();

    controller = module.get<AuthController>(AuthController);
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('register', () => {
    it('should delegate to authService.register', async () => {
      authServiceMock.register.mockResolvedValue(tokens);

      const result = await controller.register({
        email: 'a@a.com',
        password: 'password123',
      });

      expect(authServiceMock.register).toHaveBeenCalledWith(
        'a@a.com',
        'password123',
      );
      expect(result).toEqual(tokens);
    });
  });

  describe('login', () => {
    it('should delegate to authService.login with the current user', async () => {
      authServiceMock.login.mockResolvedValue(tokens);

      const result = await controller.login({
        id: '1',
        email: 'a@a.com',
        role: Role.CUSTOMER,
      });

      expect(authServiceMock.login).toHaveBeenCalledWith(
        '1',
        'a@a.com',
        Role.CUSTOMER,
      );
      expect(result).toEqual(tokens);
    });
  });

  describe('refresh', () => {
    it('should delegate to authService.refreshTokens with the current user', async () => {
      authServiceMock.refreshTokens.mockResolvedValue(tokens);

      const result = await controller.refresh({
        id: '1',
        refreshToken: 'current-refresh-token',
      });

      expect(authServiceMock.refreshTokens).toHaveBeenCalledWith(
        '1',
        'current-refresh-token',
      );
      expect(result).toEqual(tokens);
    });
  });

  describe('logout', () => {
    it('should delegate to authService.logout with the current user', async () => {
      authServiceMock.logout.mockResolvedValue(undefined);

      await controller.logout({ id: '1' });

      expect(authServiceMock.logout).toHaveBeenCalledWith('1');
    });
  });
});
