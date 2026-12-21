import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  Matches,
  Max,
  Min,
  ValidateNested,
} from "class-validator";
import { PLAN_CODES } from "../plans";

export class PlanSettingDto {
  @IsIn(PLAN_CODES)
  code!: string;

  @IsInt()
  @Min(1)
  @Max(1_000_000)
  priceBdt!: number;

  // 0 means automatic: monthly price x months.
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  regularBdt?: number;

  @IsBoolean()
  active!: boolean;

  // 0 means no limit.
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  customerLimit?: number;

  // 0 means no limit.
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  appCustomerLimit?: number;
}

export class CustomerPackDto {
  @IsInt()
  @Min(1)
  @Max(100_000)
  qty!: number;

  @IsInt()
  @Min(1)
  @Max(1_000_000)
  priceBdt!: number;

  // 0 means no struck-through price.
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  regularBdt!: number;

  @IsBoolean()
  active!: boolean;
}

export class UpdatePlatformSettingsDto {
  // Packs are bought by size, so each size may appear once.
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ArrayUnique((pack: CustomerPackDto) => pack?.qty, { message: "Each customer pack needs a different size" })
  @ValidateNested({ each: true })
  @Type(() => CustomerPackDto)
  customerPacks?: CustomerPackDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(PLAN_CODES.length)
  @ValidateNested({ each: true })
  @Type(() => PlanSettingDto)
  plans?: PlanSettingDto[];

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(365)
  trialDays?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(90)
  graceDays?: number;

  @IsOptional()
  @Matches(/^01[3-9]\d{8}$/, { message: "bKash number must look like 01712345678" })
  bkashNumber?: string;

  // Empty string clears it (hides the WhatsApp button).
  @IsOptional()
  @Matches(/^(01[3-9]\d{8})?$/, { message: "WhatsApp number must look like 01712345678" })
  supportWhatsapp?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  cashoutPerThousand?: number;

  @IsOptional()
  @IsBoolean()
  manualPaymentEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  bkashOnlineEnabled?: boolean;

  // 0 means no limit.
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  customerLimit?: number;

  // 0 means no limit.
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  appCustomerLimit?: number;

  // 0 means no limit.
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  trialCustomerLimit?: number;

  // 0 means no limit.
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  trialAppCustomerLimit?: number;
}
