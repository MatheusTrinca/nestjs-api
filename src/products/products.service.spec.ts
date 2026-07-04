import { Test, TestingModule } from '@nestjs/testing';
import { ProductsService } from './products.service';
import { PrismaService } from 'src/prisma/prisma.service';
import { NotFoundError } from 'src/common/errors';

const mockProduct = {
  id: '1',
  name: 'Test Product',
  description: 'A test product',
  price: 99.99,
  slug: 'test-product',
  userId: 'user-1',
  createdAt: new Date(),
  updatedAt: new Date(),
};

const prismaMock = {
  product: {
    findMany: jest.fn(),
    findFirst: jest.fn(),
  },
};

describe('ProductsService', () => {
  let service: ProductsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProductsService,
        { provide: PrismaService, useValue: prismaMock },
      ],
    }).compile();

    service = module.get<ProductsService>(ProductsService);
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('findAll', () => {
    it('should list products with default page and limit, without a name filter', async () => {
      const products = [mockProduct];
      prismaMock.product.findMany.mockResolvedValue(products);

      const result = await service.findAll({});

      expect(prismaMock.product.findMany).toHaveBeenCalledWith({
        skip: 0,
        take: 15,
      });
      expect(result).toEqual(products);
    });

    it('should apply custom page and limit', async () => {
      prismaMock.product.findMany.mockResolvedValue([]);

      await service.findAll({ page: 3, limit: 5 });

      expect(prismaMock.product.findMany).toHaveBeenCalledWith({
        skip: 10,
        take: 5,
      });
    });

    it('should filter by name when provided', async () => {
      prismaMock.product.findMany.mockResolvedValue([mockProduct]);

      await service.findAll({ name: 'Test' });

      expect(prismaMock.product.findMany).toHaveBeenCalledWith({
        where: { name: { contains: 'Test' } },
        skip: 0,
        take: 15,
      });
    });
  });

  describe('findByUserId', () => {
    it('should return products for a given userId', async () => {
      const products = [mockProduct];
      prismaMock.product.findMany.mockResolvedValue(products);

      const result = await service.findByUserId(mockProduct.userId);

      expect(prismaMock.product.findMany).toHaveBeenCalledWith({
        where: { userId: mockProduct.userId },
      });
      expect(result).toEqual(products);
    });

    it('should return empty array when user has no products', async () => {
      prismaMock.product.findMany.mockResolvedValue([]);

      const result = await service.findByUserId('other-user');

      expect(result).toEqual([]);
    });
  });

  describe('findOne', () => {
    it('should return a product by slug', async () => {
      prismaMock.product.findFirst.mockResolvedValue(mockProduct);

      const result = await service.findOne({ slug: mockProduct.slug });

      expect(prismaMock.product.findFirst).toHaveBeenCalledWith({
        where: { slug: mockProduct.slug },
      });
      expect(result).toEqual(mockProduct);
    });

    it('should throw NotFoundError when product is not found', async () => {
      prismaMock.product.findFirst.mockResolvedValue(null);

      await expect(service.findOne({ slug: 'non-existent' })).rejects.toThrow(
        NotFoundError,
      );
    });
  });
});
