import { Type } from "class-transformer";
import { IsEmail, IsInt, IsNotEmpty, IsOptional, IsString, Max, MaxLength, Min, ValidateNested } from "class-validator";

/** Customer message wording; an empty string goes back to the default text. */
export class MessageTemplatesDto {
  @IsOptional()
  @IsString()
  @MaxLength(1500)
  received?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1500)
  ready?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1500)
  delivered?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1500)
  due?: string;
}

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

  // 0 means the same day.
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(365)
  defaultDeliveryDays?: number;

  @IsOptional()
  @ValidateNested()
  @Type(() => MessageTemplatesDto)
  messageTemplates?: MessageTemplatesDto;
}
