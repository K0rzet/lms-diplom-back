import { IsNumber, IsString, IsOptional, Min, Max } from 'class-validator';

export class GradeAssignmentDto {
  @IsNumber()
  @Min(0)
  @Max(100)
  grade: number;

  @IsString()
  @IsOptional()
  feedback?: string;
}
