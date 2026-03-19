import { IsString, IsOptional, IsInt, IsEnum, MinLength, Min } from 'class-validator';
import { AssignmentResponseType } from '@prisma/client';

export class CreateAssignmentDto {
  @IsString()
  @MinLength(1)
  title: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsEnum(AssignmentResponseType)
  @IsOptional()
  responseType?: AssignmentResponseType;

  @IsInt()
  @Min(1)
  order: number;
}
