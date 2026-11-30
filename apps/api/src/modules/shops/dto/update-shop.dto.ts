import { IsEmail, IsNotEmpty, IsOptional, IsString, MaxLength } from "class-validator";

/** Fields a shop can edit about itself. Billing and permission fields are not editable here. */
export class UpdateShopDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  name?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  ownerName?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  phone?: string;

  // Owner's own number; an empty string removes it.
  @IsOptional()
  @IsString()
  @MaxLength(20)
  ownerPhone?: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsString()
  address?: string;
}
