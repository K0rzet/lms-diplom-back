import { IsString, IsOptional, IsInt, Min } from 'class-validator';

export class CreateLessonDto {
  @IsString()
  title: string;

  @IsString()
  @IsOptional()
  content?: string;

  @IsInt()
  @Min(1)
  order: number;
}