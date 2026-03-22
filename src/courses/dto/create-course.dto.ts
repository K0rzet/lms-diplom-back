import { IsString, IsOptional, IsEnum, IsBoolean } from 'class-validator';
import { EnrollmentType } from '@prisma/client';

export class CreateCourseDto {
  @IsString()
  title: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsEnum(EnrollmentType)
  @IsOptional()
  enrollmentType?: EnrollmentType;

  @IsBoolean()
  @IsOptional()
  isEmbeddable?: boolean;
}