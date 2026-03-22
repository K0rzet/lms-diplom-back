import { IsEmail, IsBoolean, IsOptional } from 'class-validator';

export class AddCoAuthorDto {
  @IsEmail()
  email: string;

  @IsBoolean()
  @IsOptional()
  canManageModules?: boolean;

  @IsBoolean()
  @IsOptional()
  canManageLessons?: boolean;

  @IsBoolean()
  @IsOptional()
  canManageTests?: boolean;

  @IsBoolean()
  @IsOptional()
  canManageAssignments?: boolean;

  @IsBoolean()
  @IsOptional()
  canEnrollStudents?: boolean;

  @IsBoolean()
  @IsOptional()
  canIntegrate?: boolean;

  @IsBoolean()
  @IsOptional()
  fullAccess?: boolean;
}

export class UpdateCoAuthorDto {
  @IsBoolean()
  @IsOptional()
  canManageModules?: boolean;

  @IsBoolean()
  @IsOptional()
  canManageLessons?: boolean;

  @IsBoolean()
  @IsOptional()
  canManageTests?: boolean;

  @IsBoolean()
  @IsOptional()
  canManageAssignments?: boolean;

  @IsBoolean()
  @IsOptional()
  canEnrollStudents?: boolean;

  @IsBoolean()
  @IsOptional()
  canIntegrate?: boolean;

  @IsBoolean()
  @IsOptional()
  fullAccess?: boolean;
}
