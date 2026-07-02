import { IsNumber, IsOptional, IsString, Min } from 'class-validator';

export class ProductQueryDto {
  @IsString()
  @IsOptional()
  name: string;

  @Min(1)
  @IsOptional()
  @IsNumber()
  page: number;

  @Min(1)
  @IsOptional()
  @IsNumber()
  limit: number;
}
