import { IsString, IsOptional } from 'class-validator';

export class SubmitAssignmentDto {
  @IsString()
  @IsOptional()
  text?: string;
}
