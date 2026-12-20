import { IsObject, IsOptional } from "class-validator";

/** Either map replaces that whole setting; features left out or true count as on. */
export class UpdateShopFeaturesDto {
  /** Dorjee's own switches: off here means the shop can't turn it on. */
  @IsOptional()
  @IsObject()
  adminFeatures?: Record<string, unknown>;

  /** The shop's own switches, the same ones it sees in Settings. */
  @IsOptional()
  @IsObject()
  features?: Record<string, unknown>;
}
