import { Transform } from "class-transformer";
import { IsIn, IsString, MaxLength } from "class-validator";
import { PLAN_CODES, PlanCode } from "../../subscriptions/plans";

/** Activates a plan with a coupon that makes it free. */
export class RedeemCouponDto {
  @IsIn(PLAN_CODES)
  planCode!: PlanCode;

  @Transform(({ value }) => (typeof value === "string" ? value.trim().toUpperCase() : value))
  @IsString()
  @MaxLength(30)
  couponCode!: string;
}
