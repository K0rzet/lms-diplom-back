import {
  Equals,
  IsEmail,
  IsString,
  MinLength,
  IsEnum,
  IsOptional,
  IsNotEmpty,
} from 'class-validator';
import { UserRole } from '@prisma/client';

export class RegisterDto {
  @IsEmail({}, { message: 'Введите корректный email' })
  email: string;

  @IsString({ message: 'Пароль должен быть строкой' })
  @MinLength(6, { message: 'Пароль должен содержать минимум 6 символов' })
  password: string;

  @IsString({ message: 'Имя должно быть строкой' })
  @IsNotEmpty({ message: 'Введите имя' })
  firstName: string;

  @IsString({ message: 'Фамилия должна быть строкой' })
  @IsNotEmpty({ message: 'Введите фамилию' })
  lastName: string;

  @IsEnum(UserRole, { message: 'Выберите корректную роль пользователя' })
  @IsOptional()
  role?: UserRole = UserRole.STUDENT;

  @Equals(true, {
    message: 'Необходимо дать согласие на обработку персональных данных',
  })
  personalDataConsent: boolean;

  @IsString({
    message:
      'Версия согласия на обработку персональных данных должна быть строкой',
  })
  @IsNotEmpty({
    message: 'Не передана версия согласия на обработку персональных данных',
  })
  personalDataConsentVersion: string;

  @IsString({
    message:
      'Версия политики обработки персональных данных должна быть строкой',
  })
  @IsNotEmpty({
    message: 'Не передана версия политики обработки персональных данных',
  })
  privacyPolicyVersion: string;
}
