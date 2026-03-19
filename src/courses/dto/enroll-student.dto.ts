import { IsEmail, IsOptional, IsString } from 'class-validator';

export class EnrollStudentDto {
  @IsEmail()
  @IsOptional()
  email?: string;

  @IsString()
  @IsOptional()
  userId?: string;
}

export class EnrollGroupDto {
  @IsString()
  groupId: string;
}
