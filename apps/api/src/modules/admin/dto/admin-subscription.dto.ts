import { IsIn, IsInt, IsISO8601, IsOptional, IsString, Max, MaxLength, Min } from "class-validator";

class AdminNoteDto {
  // Why the change was made; shown in the shop's change history.
  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;
}

/** Adds time to the shop's current period (trial or paid). */
export class ExtendSubscriptionDto extends AdminNoteDto {
  @IsInt()
  @Min(1)
  @Max(3650)
  amount!: number;

  @IsIn(["days", "months"])
  unit!: "days" | "months";
}

/** Sets the exact day the shop's current period ends. */
export class SetSubscriptionEndDto extends AdminNoteDto {
  @IsISO8601()
  endsAt!: string;
}

/** Ends the shop's access now. */
export class RevokeSubscriptionDto extends AdminNoteDto {}
