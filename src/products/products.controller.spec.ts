import { Test, TestingModule } from '@nestjs/testing';
import { ProductsController } from './products.controller';
import { ProductsService } from './products.service';

const mockProduct = {
  id: '1',
  name: 'Test Product',
  description: 'A test product',
  price: 99.99,
  slug: 'test-product',
  createdAt: new Date(),
  updatedAt: new Date(),
};

const productsServiceMock = {
  findAll: jest.fn(),
  findOne: jest.fn(),
};

describe('ProductsController', () => {
  let controller: ProductsController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ProductsController],
      providers: [{ provide: ProductsService, useValue: productsServiceMock }],
    }).compile();

    controller = module.get<ProductsController>(ProductsController);
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('findAll', () => {
    it('should delegate to productsService.findAll with the query dto', async () => {
      const products = [mockProduct];
      productsServiceMock.findAll.mockResolvedValue(products);

      const queryDto = { name: 'Test', page: 1, limit: 10 };
      const result = await controller.findAll(queryDto);

      expect(productsServiceMock.findAll).toHaveBeenCalledWith(queryDto);
      expect(result).toEqual(products);
    });
  });

  describe('findOne', () => {
    it('should delegate to productsService.findOne with the slug', async () => {
      productsServiceMock.findOne.mockResolvedValue(mockProduct);

      const result = await controller.findOne(mockProduct.slug);

      expect(productsServiceMock.findOne).toHaveBeenCalledWith({
        slug: mockProduct.slug,
      });
      expect(result).toEqual(mockProduct);
    });
  });
});
