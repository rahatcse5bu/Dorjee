import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEmail,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  Matches,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";

/** Customer message wording for one language; an empty string goes back to the default text. */
export class MessageTextsDto {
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

/** Wording per language (bn, en). Top-level kinds are older one-language wording, still read. */
export class MessageTemplatesDto extends MessageTextsDto {
  @IsOptional()
  @ValidateNested()
  @Type(() => MessageTextsDto)
  bn?: MessageTextsDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => MessageTextsDto)
  en?: MessageTextsDto;
}

/** Pen strokes only ("M10 20L12 24…"), so nothing but a drawing can be stored. */
const SIGNATURE = /^(?:M\d{1,3} \d{1,3}(?:L\d{1,3} \d{1,3})+)*$/;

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

  // The shop's Facebook page; an empty string removes it.
  @IsOptional()
  @IsString()
  @MaxLength(300)
  @Matches(/^(https?:\/\/\S+)?$/i, { message: "The Facebook link must start with https://" })
  facebookUrl?: string;

  @IsOptional()
  @IsIn(["off", "link", "qr"])
  facebookMemo?: "off" | "link" | "qr";

  // An empty string removes it.
  @IsOptional()
  @IsString()
  @MaxLength(30_000)
  @Matches(SIGNATURE, { message: "The signature isn't valid. Please draw it again." })
  signature?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => MessageTemplatesDto)
  messageTemplates?: MessageTemplatesDto;

  // The shop's stock types and units: at least one each, names up to 40 characters.
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  @Matches(/\S/, { each: true, message: "List entries can't be blank" })
  stockCategories?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  @Matches(/\S/, { each: true, message: "List entries can't be blank" })
  stockUnits?: string[];

  // Fabric names the order form suggests; may be empty.
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  @Matches(/\S/, { each: true, message: "List entries can't be blank" })
  fabricNames?: string[];

  // The shop's own feature switches, { feature: false } to turn one off; replaces the whole set.
  @IsOptional()
  @IsObject()
  features?: Record<string, unknown>;
}
