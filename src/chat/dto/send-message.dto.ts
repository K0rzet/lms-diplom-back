import { IsString, IsOptional, MinLength } from 'class-validator';

export class SendMessageDto {
  @IsString()
  @MinLength(1)
  message: string;

  @IsString()
  @IsOptional()
  lessonTitle?: string;

  @IsString()
  @IsOptional()
  courseTitle?: string;
}