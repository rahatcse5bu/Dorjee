import { IsIn, IsInt, IsOptional, Max, Min } from "class-validator";

/** How a shop numbers new orders, and the number the next one gets. */
export class OrderNumberingDto {
  @IsOptional()
  @IsIn(["auto", "custom"])
  mode?: "auto" | "custom";

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(999_999_999)
  next?: number;
}
