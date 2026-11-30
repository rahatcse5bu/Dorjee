import { IsBoolean } from "class-validator";

export class UpdateShopBackupDto {
  @IsBoolean()
  enabled!: boolean;
}
