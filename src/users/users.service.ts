import { Injectable } from '@nestjs/common';
import { Prisma } from 'generated/prisma/client';
import { PrismaService } from 'src/prisma/prisma.service';
import { UserAlreadyExistsError } from './errors';

@Injectable()
export class UsersService {
  constructor(private readonly prismaService: PrismaService) {}

  async create(data: Prisma.UserCreateInput) {
    const userExists = await this.prismaService.user.findFirst({
      where: {
        email: data.email,
      },
    });

    if (userExists) {
      throw new UserAlreadyExistsError(data.email);
    }

    return this.prismaService.user.create({ data });
  }

  findByEmail(email: string) {
    return this.prismaService.user.findFirst({ where: { email } });
  }

  findById(id: string) {
    return this.prismaService.user.findFirst({ where: { id } });
  }

  updateHashedRefreshToken(id: string, hashedRefreshToken: string | null) {
    return this.prismaService.user.update({
      where: { id },
      data: { hashedRefreshToken },
    });
  }
}
