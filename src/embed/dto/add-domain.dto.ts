import { IsString, IsNotEmpty, Matches, IsBoolean, IsOptional } from 'class-validator';

export class AddDomainDto {
  @IsString()
  @IsNotEmpty()
  @Matches(
    /^(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,}$/,
    { message: 'Некорректный формат домена. Пример: example.com' },
  )
  domain: string;
}

export class CreateIntegrationKeyDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsBoolean()
  @IsOptional()
  allowAnonymous?: boolean;
}
