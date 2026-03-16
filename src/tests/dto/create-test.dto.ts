import { IsString, IsOptional } from 'class-validator';

export class CreateTestDto {
  @IsString()
  title: string;

  @IsString()
  @IsOptional()
  description?: string;
}