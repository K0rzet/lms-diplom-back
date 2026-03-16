import { IsString, IsOptional, IsEnum, IsArray } from 'class-validator';
import { QuestionType } from '@prisma/client';

export class CreateQuestionDto {
  @IsString()
  text: string;

  @IsEnum(QuestionType)
  type: QuestionType;

  @IsArray()
  @IsOptional()
  options?: string[];

  @IsString()
  correctAnswer: string; // JSON string

  @IsString()
  @IsOptional()
  explanation?: string;
}