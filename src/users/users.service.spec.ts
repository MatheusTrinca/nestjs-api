import { Test, TestingModule } from '@nestjs/testing';
import { UsersService } from './users.service';
import { PrismaService } from 'src/prisma/prisma.service';
import { UserAlreadyExistsError } from './errors';
import { Role } from 'generated/prisma/enums';

const mockUser = {
  id: '1',
  email: 'a@a.com',
  password: 'hashed-password',
  role: Role.CUSTOMER,
  hashedRefreshToken: null,
  createdAt: new Date(),
  updatedAt: new Date(),
};

const prismaMock = {
  user: {
    findFirst: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  },
};

describe('UsersService', () => {
  let service: UsersService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: PrismaService, useValue: prismaMock },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('create', () => {
    it('should create a user when email does not exist', async () => {
      prismaMock.user.findFirst.mockResolvedValue(null);
      prismaMock.user.create.mockResolvedValue(mockUser);

      const result = await service.create({
        email: mockUser.email,
        password: mockUser.password,
      });

      expect(prismaMock.user.findFirst).toHaveBeenCalledWith({
        where: { email: mockUser.email },
      });
      expect(prismaMock.user.create).toHaveBeenCalledWith({
        data: { email: mockUser.email, password: mockUser.password },
      });
      expect(result).toEqual(mockUser);
    });

    it('should throw UserAlreadyExistsError when email already exists', async () => {
      prismaMock.user.findFirst.mockResolvedValue(mockUser);

      await expect(
        service.create({ email: mockUser.email, password: 'other' }),
      ).rejects.toThrow(UserAlreadyExistsError);

      expect(prismaMock.user.create).not.toHaveBeenCalled();
    });
  });

  describe('findByEmail', () => {
    it('should return the user when found', async () => {
      prismaMock.user.findFirst.mockResolvedValue(mockUser);

      const result = await service.findByEmail(mockUser.email);

      expect(prismaMock.user.findFirst).toHaveBeenCalledWith({
        where: { email: mockUser.email },
      });
      expect(result).toEqual(mockUser);
    });

    it('should return null when not found', async () => {
      prismaMock.user.findFirst.mockResolvedValue(null);

      const result = await service.findByEmail('missing@a.com');

      expect(result).toBeNull();
    });
  });

  describe('findById', () => {
    it('should return the user when found', async () => {
      prismaMock.user.findFirst.mockResolvedValue(mockUser);

      const result = await service.findById(mockUser.id);

      expect(prismaMock.user.findFirst).toHaveBeenCalledWith({
        where: { id: mockUser.id },
      });
      expect(result).toEqual(mockUser);
    });

    it('should return null when not found', async () => {
      prismaMock.user.findFirst.mockResolvedValue(null);

      const result = await service.findById('non-existent');

      expect(result).toBeNull();
    });
  });

  describe('updateHashedRefreshToken', () => {
    it('should update the hashed refresh token', async () => {
      const updatedUser = { ...mockUser, hashedRefreshToken: 'hashed-token' };
      prismaMock.user.update.mockResolvedValue(updatedUser);

      const result = await service.updateHashedRefreshToken(
        mockUser.id,
        'hashed-token',
      );

      expect(prismaMock.user.update).toHaveBeenCalledWith({
        where: { id: mockUser.id },
        data: { hashedRefreshToken: 'hashed-token' },
      });
      expect(result).toEqual(updatedUser);
    });

    it('should clear the hashed refresh token when passed null', async () => {
      prismaMock.user.update.mockResolvedValue({
        ...mockUser,
        hashedRefreshToken: null,
      });

      await service.updateHashedRefreshToken(mockUser.id, null);

      expect(prismaMock.user.update).toHaveBeenCalledWith({
        where: { id: mockUser.id },
        data: { hashedRefreshToken: null },
      });
    });
  });
});
