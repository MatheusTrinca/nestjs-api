import { Injectable } from '@nestjs/common';
import { Prisma } from 'generated/prisma/client';
import { NotFoundError } from 'src/common/errors';
import { PrismaService } from 'src/prisma/prisma.service';

@Injectable()
export class ProductsService {
  constructor(private readonly prismaService: PrismaService) {}

  findAll(dto: { name?: string; page?: number; limit?: number }) {
    const { name, page = 1, limit = 15 } = dto;

    return this.prismaService.product.findMany({
      ...(name && {
        where: {
          name: {
            contains: name,
          },
        },
      }),
      skip: (page - 1) * limit,
      take: limit,
    });
  }

  findByUserId(userId: string) {
    return this.prismaService.product.findMany({ where: { userId } });
  }

  async findOne(where: Prisma.ProductWhereUniqueInput) {
    const product = await this.prismaService.product.findFirst({ where });

    if (!product) {
      throw new NotFoundError('Product', where.slug || '', 'slug');
    }

    return product;
  }
}
