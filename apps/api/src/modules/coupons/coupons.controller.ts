import { Body, Controller, Delete, Get, Param, Patch, Post, UseGuards } from "@nestjs/common";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { AuthUser } from "../common/auth-user";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { Roles } from "../common/decorators/roles.decorator";
import { SkipSubscriptionCheck } from "../common/decorators/skip-subscription.decorator";
import { RolesGuard } from "../common/guards/roles.guard";
import { TenantGuard } from "../common/guards/tenant.guard";
import { PermissionsGuard, RequirePermission } from "../permissions/permissions.guard";
import { CouponsService } from "./coupons.service";
import { CheckCouponDto, CreateCouponDto, UpdateCouponDto } from "./dto/coupon.dto";

@Controller()
export class CouponsController {
  constructor(private readonly coupons: CouponsService) {}

  /** A shop checks a code and sees every plan's price with it. Works while locked, so a shop can pay. */
  @Post("shops/:shopId/coupons/check")
  @UseGuards(JwtAuthGuard, TenantGuard, PermissionsGuard)
  @SkipSubscriptionCheck()
  @RequirePermission(["subscription", "manage"])
  check(@Param("shopId") shopId: string, @Body() dto: CheckCouponDto) {
    return this.coupons.quote(shopId, dto.code);
  }

  @Get("admin/coupons")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("super_admin", "admin_finance")
  list() {
    return this.coupons.list();
  }

  @Post("admin/coupons")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("super_admin", "admin_finance")
  create(@Body() dto: CreateCouponDto, @CurrentUser() user: AuthUser) {
    return this.coupons.create(dto, user.sub);
  }

  @Patch("admin/coupons/:id")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("super_admin", "admin_finance")
  update(@Param("id") id: string, @Body() dto: UpdateCouponDto) {
    return this.coupons.update(id, dto);
  }

  @Delete("admin/coupons/:id")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles("super_admin", "admin_finance")
  remove(@Param("id") id: string) {
    return this.coupons.remove(id);
  }
}
