import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { Prisma } from 'generated/prisma/client';
import { ProductSlugAlreadyExistsError } from './errors';

@Injectable()
export class ProductsService {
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

  findOne(where: Prisma.ProductWhereUniqueInput) {
    return this.prismaService.product.findUnique({ where });
  }

  update(
    where: Prisma.ProductWhereUniqueInput,
    data: Prisma.ProductUpdateInput,
  ) {
    return this.prismaService.product.update({ where, data });
  }

  remove(where: Prisma.ProductWhereUniqueInput) {
    return this.prismaService.product.delete({ where });
  }
}
