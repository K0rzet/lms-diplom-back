import { IsString, IsOptional, IsInt, Min, IsEnum, IsBoolean } from 'class-validator';
import { TestType, TestAccess } from '@prisma/client';

export class CreateTestDto {
  @IsString()
  title: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsInt()
  @Min(1)
  @IsOptional()
  maxAttempts?: number;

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
