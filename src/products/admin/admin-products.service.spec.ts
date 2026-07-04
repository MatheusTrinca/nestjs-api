import { Test, TestingModule } from '@nestjs/testing';
import { AdminProductsService } from './admin-products.service';
import { PrismaService } from 'src/prisma/prisma.service';
import { ProductOwnershipError, ProductSlugAlreadyExistsError } from './errors';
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
    findUnique: jest.fn(),
    findFirst: jest.fn(),
    create: jest.fn(),
    findMany: jest.fn(),
    count: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  },
};

describe('AdminProductsService', () => {
  let service: AdminProductsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AdminProductsService,
        { provide: PrismaService, useValue: prismaMock },
      ],
    }).compile();

    service = module.get<AdminProductsService>(AdminProductsService);
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('create', () => {
    it('should create a product when slug does not exist', async () => {
      prismaMock.product.findUnique.mockResolvedValue(null);
      prismaMock.product.create.mockResolvedValue(mockProduct);

      const result = await service.create({
        name: mockProduct.name,
        description: mockProduct.description,
        price: mockProduct.price,
        slug: mockProduct.slug,
        user: { connect: { id: mockProduct.userId } },
      });

      expect(prismaMock.product.findUnique).toHaveBeenCalledWith({
        where: { slug: mockProduct.slug },
      });
      expect(prismaMock.product.create).toHaveBeenCalledWith({
        data: {
          name: mockProduct.name,
          description: mockProduct.description,
          price: mockProduct.price,
          slug: mockProduct.slug,
          user: { connect: { id: mockProduct.userId } },
        },
      });
      expect(result).toEqual(mockProduct);
    });

    it('should throw ProductSlugAlreadyExistsError when slug already exists', async () => {
      prismaMock.product.findUnique.mockResolvedValue(mockProduct);

      await expect(
        service.create({
          name: 'Another Product',
          price: 49.99,
          slug: mockProduct.slug,
        }),
      ).rejects.toThrow(ProductSlugAlreadyExistsError);

      expect(prismaMock.product.create).not.toHaveBeenCalled();
    });

    it('should throw with correct message when slug already exists', async () => {
      prismaMock.product.findUnique.mockResolvedValue(mockProduct);

      await expect(
        service.create({ name: 'Another', price: 10, slug: mockProduct.slug }),
      ).rejects.toThrow(
        `Product with slug "${mockProduct.slug}" already exists.`,
      );
    });
  });

  describe('findAll', () => {
    it('should return paginated products with default page and limit', async () => {
      const products = [mockProduct];
      prismaMock.product.findMany.mockResolvedValue(products);
      prismaMock.product.count.mockResolvedValue(1);

      const result = await service.findAll();

      expect(prismaMock.product.findMany).toHaveBeenCalledWith({
        skip: 0,
        take: 10,
      });
      expect(result).toEqual({
        data: products,
        total: 1,
        page: 1,
        limit: 10,
        totalPages: 1,
      });
    });

    it('should apply custom page and limit', async () => {
      prismaMock.product.findMany.mockResolvedValue([]);
      prismaMock.product.count.mockResolvedValue(25);

      const result = await service.findAll({ page: 3, limit: 5 });

      expect(prismaMock.product.findMany).toHaveBeenCalledWith({
        skip: 10,
        take: 5,
      });
      expect(result).toEqual({
        data: [],
        total: 25,
        page: 3,
        limit: 5,
        totalPages: 5,
      });
    });

    it('should calculate totalPages correctly with remainder', async () => {
      prismaMock.product.findMany.mockResolvedValue([]);
      prismaMock.product.count.mockResolvedValue(11);

      const result = await service.findAll({ page: 1, limit: 10 });

      expect(result.totalPages).toBe(2);
    });

    it('should return totalPages 0 when there are no products', async () => {
      prismaMock.product.findMany.mockResolvedValue([]);
      prismaMock.product.count.mockResolvedValue(0);

      const result = await service.findAll();

      expect(result.totalPages).toBe(0);
    });
  });

  describe('findOne', () => {
    it('should return a product by id', async () => {
      prismaMock.product.findFirst.mockResolvedValue(mockProduct);

      const result = await service.findOne({ id: mockProduct.id });

      expect(prismaMock.product.findFirst).toHaveBeenCalledWith({
        where: { id: mockProduct.id },
      });
      expect(result).toEqual(mockProduct);
    });

    it('should throw NotFoundError when product is not found', async () => {
      prismaMock.product.findFirst.mockResolvedValue(null);

      await expect(service.findOne({ id: 'non-existent' })).rejects.toThrow(
        NotFoundError,
      );
    });
  });

  describe('update', () => {
    it('should update a product when the requesting user is the owner', async () => {
      const updatedProduct = { ...mockProduct, name: 'Updated Name' };
      prismaMock.product.findFirst.mockResolvedValue(mockProduct);
      prismaMock.product.update.mockResolvedValue(updatedProduct);

      const result = await service.update(
        { id: mockProduct.id },
        { name: 'Updated Name' },
        mockProduct.userId,
      );

      expect(prismaMock.product.findFirst).toHaveBeenCalledWith({
        where: { id: mockProduct.id },
      });
      expect(prismaMock.product.update).toHaveBeenCalledWith({
        where: { id: mockProduct.id },
        data: { name: 'Updated Name' },
      });
      expect(result).toEqual(updatedProduct);
    });

    it('should throw NotFoundError when product does not exist', async () => {
      prismaMock.product.findFirst.mockResolvedValue(null);

      await expect(
        service.update({ id: 'non-existent' }, { name: 'Updated Name' }, 'any-user'),
      ).rejects.toThrow(NotFoundError);

      expect(prismaMock.product.update).not.toHaveBeenCalled();
    });

    it('should throw ProductOwnershipError when the requesting user is not the owner', async () => {
      prismaMock.product.findFirst.mockResolvedValue(mockProduct);

      await expect(
        service.update({ id: mockProduct.id }, { name: 'Updated Name' }, 'other-user'),
      ).rejects.toThrow(ProductOwnershipError);

      expect(prismaMock.product.update).not.toHaveBeenCalled();
    });
  });

  describe('findByUserEmail', () => {
    it('should return products filtered by user email', async () => {
      const products = [mockProduct];
      prismaMock.product.findMany.mockResolvedValue(products);

      const result = await service.findByUserEmail('admin@admin.com');

      expect(prismaMock.product.findMany).toHaveBeenCalledWith({
        where: { user: { email: 'admin@admin.com' } },
      });
      expect(result).toEqual(products);
    });

    it('should return empty array when user has no products', async () => {
      prismaMock.product.findMany.mockResolvedValue([]);

      const result = await service.findByUserEmail('noone@admin.com');

      expect(result).toEqual([]);
    });
  });

  describe('remove', () => {
    it('should delete a product when the requesting user is the owner', async () => {
      prismaMock.product.findFirst.mockResolvedValue(mockProduct);
      prismaMock.product.delete.mockResolvedValue(mockProduct);

      const result = await service.remove({ id: mockProduct.id }, mockProduct.userId);

      expect(prismaMock.product.findFirst).toHaveBeenCalledWith({
        where: { id: mockProduct.id },
      });
      expect(prismaMock.product.delete).toHaveBeenCalledWith({
        where: { id: mockProduct.id },
      });
      expect(result).toEqual(mockProduct);
    });

    it('should throw NotFoundError when product does not exist', async () => {
      prismaMock.product.findFirst.mockResolvedValue(null);

      await expect(service.remove({ id: 'non-existent' }, 'any-user')).rejects.toThrow(
        NotFoundError,
      );

      expect(prismaMock.product.delete).not.toHaveBeenCalled();
    });

    it('should throw ProductOwnershipError when the requesting user is not the owner', async () => {
      prismaMock.product.findFirst.mockResolvedValue(mockProduct);

      await expect(service.remove({ id: mockProduct.id }, 'other-user')).rejects.toThrow(
        ProductOwnershipError,
      );

      expect(prismaMock.product.delete).not.toHaveBeenCalled();
    });
  });
});
