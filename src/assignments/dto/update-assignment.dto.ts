import { IsString, IsOptional, IsEnum, MinLength } from 'class-validator';
import { AssignmentResponseType } from '@prisma/client';

export class UpdateAssignmentDto {
  @IsString()
  @MinLength(1)
  @IsOptional()
  title?: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsEnum(AssignmentResponseType)
  @IsOptional()
  responseType?: AssignmentResponseType;
}
