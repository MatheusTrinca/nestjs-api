import { Test, TestingModule } from '@nestjs/testing';
import { AdminProductsController } from './admin-products.controller';
import { AdminProductsService } from './admin-products.service';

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

const serviceMock = {
  create: jest.fn(),
  findAll: jest.fn(),
  findOne: jest.fn(),
  findByUserEmail: jest.fn(),
  update: jest.fn(),
  remove: jest.fn(),
};

describe('AdminProductsController', () => {
  let controller: AdminProductsController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AdminProductsController],
      providers: [{ provide: AdminProductsService, useValue: serviceMock }],
    }).compile();

    controller = module.get<AdminProductsController>(AdminProductsController);
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('create', () => {
    it('should call service.create with the dto and return the result', async () => {
      serviceMock.create.mockResolvedValue(mockProduct);

      const dto = {
        name: mockProduct.name,
        description: mockProduct.description,
        price: mockProduct.price,
        slug: mockProduct.slug,
        userId: mockProduct.userId,
      };

      const result = await controller.create(dto);

      expect(serviceMock.create).toHaveBeenCalledWith(dto);
      expect(result).toEqual(mockProduct);
    });
  });

  describe('findAll', () => {
    it('should call service.findAll with parsed page and limit', async () => {
      const paginated = {
        data: [mockProduct],
        total: 1,
        page: 2,
        limit: 5,
        totalPages: 1,
      };
      serviceMock.findAll.mockResolvedValue(paginated);

      const result = await controller.findAll('2', '5');

      expect(serviceMock.findAll).toHaveBeenCalledWith({ page: 2, limit: 5 });
      expect(result).toEqual(paginated);
    });

    it('should pass undefined when page and limit are not provided', async () => {
      serviceMock.findAll.mockResolvedValue({
        data: [],
        total: 0,
        page: 1,
        limit: 10,
        totalPages: 0,
      });

      await controller.findAll(undefined, undefined);

      expect(serviceMock.findAll).toHaveBeenCalledWith({
        page: undefined,
        limit: undefined,
      });
    });
  });

  describe('findOne', () => {
    it('should call service.findOne with the id and return the result', async () => {
      serviceMock.findOne.mockResolvedValue(mockProduct);

      const result = await controller.findOne(mockProduct.id);

      expect(serviceMock.findOne).toHaveBeenCalledWith({ id: mockProduct.id });
      expect(result).toEqual(mockProduct);
    });
  });

  describe('findByUserEmail', () => {
    it('should call service.findByUserEmail with the email and return the result', async () => {
      const products = [mockProduct];
      serviceMock.findByUserEmail.mockResolvedValue(products);

      const result = await controller.findByUserEmail('admin@admin.com');

      expect(serviceMock.findByUserEmail).toHaveBeenCalledWith('admin@admin.com');
      expect(result).toEqual(products);
    });
  });

  describe('update', () => {
    it('should call service.update with id, dto and user id, and return the result', async () => {
      const updatedProduct = { ...mockProduct, name: 'Updated' };
      serviceMock.update.mockResolvedValue(updatedProduct);

      const result = await controller.update(
        mockProduct.id,
        { name: 'Updated' },
        { id: mockProduct.userId },
      );

      expect(serviceMock.update).toHaveBeenCalledWith(
        { id: mockProduct.id },
        { name: 'Updated' },
        mockProduct.userId,
      );
      expect(result).toEqual(updatedProduct);
    });
  });

  describe('remove', () => {
    it('should call service.remove with id and user id, and return the result', async () => {
      serviceMock.remove.mockResolvedValue(mockProduct);

      const result = await controller.remove(mockProduct.id, { id: mockProduct.userId });

      expect(serviceMock.remove).toHaveBeenCalledWith(
        { id: mockProduct.id },
        mockProduct.userId,
      );
      expect(result).toEqual(mockProduct);
    });
  });

  describe('uploadImage', () => {
    const mockFile = {
      filename: 'product-image.jpg',
      originalname: 'product.jpg',
      mimetype: 'image/jpeg',
      size: 1024,
    } as Express.Multer.File;

    it('should call service.update with imageUrl and user id, and return the result', async () => {
      const updatedProduct = { ...mockProduct, imageUrl: '/uploads/products/product-image.jpg' };
      serviceMock.update.mockResolvedValue(updatedProduct);

      const result = await controller.uploadImage(
        mockProduct.id,
        mockFile,
        { id: mockProduct.userId },
      );

      expect(serviceMock.update).toHaveBeenCalledWith(
        { id: mockProduct.id },
        { imageUrl: '/uploads/products/product-image.jpg' },
        mockProduct.userId,
      );
      expect(result).toEqual(updatedProduct);
    });

    it('should throw BadRequestException when no file is provided', () => {
      expect(() =>
        controller.uploadImage(mockProduct.id, undefined, { id: mockProduct.userId }),
      ).toThrow('No file was sent.');
      expect(serviceMock.update).not.toHaveBeenCalled();
    });
  });
});
