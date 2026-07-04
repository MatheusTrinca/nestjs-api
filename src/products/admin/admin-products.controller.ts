import {
  BadRequestException,
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
  HttpCode,
  UseFilters,
  UseGuards,
  UseInterceptors,
  UploadedFile,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { AdminProductsService } from './admin-products.service';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { ProductAlreadyExistsErrorFilter } from './filters/product-already-exists.filter';
import { ProductOwnershipFilter } from './filters/product-ownership.filter';
import { Roles } from 'src/auth/decorators/roles.decorator';
import { Role } from 'generated/prisma/enums';
import { RolesGuard } from 'src/auth/guards/roles.guard';
import { JwtAccessAuthGuard } from 'src/auth/guards/jwt-access-auth.guard';
import { CurrentUser } from 'src/auth/decorators/current-user.decorator';
import { productImageMulterOptions } from './config/product-image.multer-options';

@Roles(Role.ADMIN)
@UseGuards(JwtAccessAuthGuard, RolesGuard)
@UseFilters(ProductAlreadyExistsErrorFilter, ProductOwnershipFilter)
@Controller('admin/products')
export class AdminProductsController {
  constructor(private readonly adminProductsService: AdminProductsService) {}

  @Post()
  create(@Body() createProductDto: CreateProductDto) {
    return this.adminProductsService.create(createProductDto);
  }

  @Get()
  findAll(@Query('page') page?: string, @Query('limit') limit?: string) {
    return this.adminProductsService.findAll({
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Get('by-email')
  findByUserEmail(@Query('email') email: string) {
    return this.adminProductsService.findByUserEmail(email);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.adminProductsService.findOne({ id });
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() updateProductDto: UpdateProductDto,
    @CurrentUser() user: { id: string },
  ) {
    return this.adminProductsService.update({ id }, updateProductDto, user.id);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id') id: string, @CurrentUser() user: { id: string }) {
    return this.adminProductsService.remove({ id }, user.id);
  }

  @Post(':id/image')
  @UseInterceptors(FileInterceptor('file', productImageMulterOptions))
  uploadImage(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() user: { id: string },
  ) {
    if (!file) {
      throw new BadRequestException('No file was sent.');
    }

    const imageUrl = `/uploads/products/${file.filename}`;

    return this.adminProductsService.update({ id }, { imageUrl }, user.id);
  }
}
