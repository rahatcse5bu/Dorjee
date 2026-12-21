import { Transform } from "class-transformer";
import { IsIn, IsInt, IsOptional, IsString, MaxLength, Min } from "class-validator";
import { PLAN_CODES, PlanCode } from "../../subscriptions/plans";

export class CreateBkashPaymentDto {
  // Defaults to the monthly plan.
  @IsOptional()
  @IsIn(PLAN_CODES)
  planCode?: PlanCode;

  /** The shop app's origin (e.g. https://dorjee.shop), where bKash sends the user back to. */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  returnOrigin?: string;

  // Optional coupon code from the admin.
  @IsOptional()
  @Transform(({ value }) => (typeof value === "string" ? value.trim().toUpperCase() : value))
  @IsString()
  @MaxLength(30)
  couponCode?: string;

  /** Buys this many extra customers from the Market instead of a plan. */
  @IsOptional()
  @IsInt()
  @Min(1)
  extraCustomers?: number;
}
