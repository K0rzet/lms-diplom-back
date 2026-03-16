import { IsString, IsOptional, IsInt, Min } from 'class-validator';

export class CreateModuleDto {
  @IsString()
  title: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsInt()
  @Min(1)
  order: number;
}