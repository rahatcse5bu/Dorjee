import { Transform } from "class-transformer";
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsMongoId,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from "class-validator";
import { PLAN_CODES } from "../../subscriptions/plans";
import { DISCOUNT_TYPES } from "../coupon.schema";

const upper = ({ value }: { value: unknown }) => (typeof value === "string" ? value.trim().toUpperCase() : value);

export class CreateCouponDto {
  @Transform(upper)
  @Matches(/^[A-Z0-9_-]{3,30}$/, { message: "Code must be 3–30 letters, numbers, - or _" })
  code!: string;

  @IsIn(DISCOUNT_TYPES)
  discountType!: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1)
  @Max(1_000_000)
  value!: number;

  @IsOptional()
  @IsMongoId()
  shopId?: string | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(PLAN_CODES.length)
  @IsIn(PLAN_CODES, { each: true })
  planCodes?: string[];

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  maxUses?: number | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1000)
  perShopLimit?: number;

  @IsOptional()
  @IsDateString()
  expiresAt?: string | null;

  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  note?: string;
}

/** Everything but the code can change; null clears shop, limit and expiry. */
export class UpdateCouponDto {
  @IsOptional()
  @IsIn(DISCOUNT_TYPES)
  discountType?: string;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1)
  @Max(1_000_000)
  value?: number;

  @IsOptional()
  @IsMongoId()
  shopId?: string | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(PLAN_CODES.length)
  @IsIn(PLAN_CODES, { each: true })
  planCodes?: string[];

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  maxUses?: number | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1000)
  perShopLimit?: number;

  @IsOptional()
  @IsDateString()
  expiresAt?: string | null;

  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  note?: string;
}

export class CheckCouponDto {
  @Transform(upper)
  @IsString()
  @MaxLength(30)
  code!: string;
}
