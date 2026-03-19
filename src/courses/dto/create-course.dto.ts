import { IsString, IsOptional, IsEnum } from 'class-validator';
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
}