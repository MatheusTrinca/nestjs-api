import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { Prisma } from 'generated/prisma/client';
import { ProductOwnershipError, ProductSlugAlreadyExistsError } from './errors';
import { NotFoundError } from 'src/common/errors';

@Injectable()
export class AdminProductsService {
  constructor(private readonly prismaService: PrismaService) {}

  async create(data: Prisma.ProductCreateInput) {
    const productExists = await this.prismaService.product.findUnique({
      where: { slug: data.slug },
    });

    if (productExists) {
      throw new ProductSlugAlreadyExistsError(data.slug);
    }

    return this.prismaService.product.create({ data });
  }

  async findAll({
    page = 1,
    limit = 10,
  }: { page?: number; limit?: number } = {}) {
    const skip = (page - 1) * limit;
    const [data, total] = await Promise.all([
      this.prismaService.product.findMany({ skip, take: limit }),
      this.prismaService.product.count(),
    ]);

    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async findOne(where: Prisma.ProductWhereUniqueInput) {
    const product = await this.prismaService.product.findFirst({ where });

    if (!product) {
      throw new NotFoundError('Product', where.id || '');
    }

    return product;
  }

  async update(
    where: Prisma.ProductWhereUniqueInput,
    data: Prisma.ProductUpdateInput,
    requestingUserId: string,
  ) {
    const product = await this.prismaService.product.findFirst({ where });

    if (!product) {
      throw new NotFoundError('Product', where.id || '');
    }

    if (product.userId !== requestingUserId) {
      throw new ProductOwnershipError();
    }

    return this.prismaService.product.update({ where, data });
  }

  async findByUserEmail(email: string) {
    return this.prismaService.product.findMany({
      where: { user: { email } },
    });
  }

  async remove(where: Prisma.ProductWhereUniqueInput, requestingUserId: string) {
    const product = await this.prismaService.product.findFirst({ where });

    if (!product) {
      throw new NotFoundError('Product', where.id || '');
    }

    if (product.userId !== requestingUserId) {
      throw new ProductOwnershipError();
    }

    return this.prismaService.product.delete({ where });
  }
}
