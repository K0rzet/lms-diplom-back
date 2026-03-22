import { IsString, IsOptional, IsInt, Min, IsEnum, IsBoolean } from 'class-validator';
import { TestType, TestAccess } from '@prisma/client';

export class UpdateTestDto {
  @IsString()
  @IsOptional()
  title?: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsInt()
  @Min(1)
  @IsOptional()
  maxAttempts?: number | null;

  @IsEnum(TestType)
  @IsOptional()
  type?: TestType;

  @IsEnum(TestAccess)
  @IsOptional()
  access?: TestAccess;

  @IsBoolean()
  @IsOptional()
  isEmbeddable?: boolean;
}
