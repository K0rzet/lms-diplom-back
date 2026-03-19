import { IsString, IsOptional, IsInt, Min } from 'class-validator';

export class UpdateTestDto {
  @IsString()
  @IsOptional()
  title?: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsInt()
  @Min(1)
  @IsOptional()
  maxAttempts?: number | null;
}
