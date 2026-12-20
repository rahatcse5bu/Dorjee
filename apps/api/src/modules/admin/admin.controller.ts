import { Body, Controller, Get, NotFoundException, Param, Post, Put, Query, UseGuards } from "@nestjs/common";
import { isValidObjectId } from "mongoose";
import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { AuthUser } from "../common/auth-user";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { Roles } from "../common/decorators/roles.decorator";
import { RolesGuard } from "../common/guards/roles.guard";
import { SubscriptionsService } from "../subscriptions/subscriptions.service";
import { AdminShopDataService, PageQuery } from "./admin-shop-data.service";
import { AdminService } from "./admin.service";
import { ExtendSubscriptionDto, RevokeSubscriptionDto, SetSubscriptionEndDto } from "./dto/admin-subscription.dto";
import { UpdateShopBackupDto } from "./dto/update-shop-backup.dto";
import { UpdateShopLimitsDto } from "./dto/update-shop-limits.dto";
import { UpdateShopFeaturesDto } from "./dto/update-shop-features.dto";

@Controller("admin")
@UseGuards(JwtAuthGuard, RolesGuard)
export class AdminController {
  constructor(
    private readonly adminService: AdminService,
    private readonly shopData: AdminShopDataService,
    private readonly subscriptions: SubscriptionsService,
  ) {}

  @Get("health")
  @Roles("super_admin", "admin_finance", "admin_support")
  health() {
    return { ok: true, system: "dorjee-admin" };
  }

  /** One shop's profile, subscription, staff, payments and usage numbers. */
  @Get("shops/:shopId")
  @Roles("super_admin", "admin_finance", "admin_support")
  shop(@Param("shopId") shopId: string) {
    return this.adminService.shopOverview(shopId);
  }

  /** Raise or lower one shop's customer limits; null returns to the platform setting. */
  @Put("shops/:shopId/limits")
  @Roles("super_admin", "admin_finance")
  updateLimits(@Param("shopId") shopId: string, @Body() dto: UpdateShopLimitsDto) {
    return this.adminService.updateShopLimits(shopId, dto);
  }

  /** Turns backup download and restore on or off for one shop (off by default). */
  @Put("shops/:shopId/backup")
  @Roles("super_admin", "admin_finance")
  updateBackup(@Param("shopId") shopId: string, @Body() dto: UpdateShopBackupDto) {
    return this.adminService.updateShopBackup(shopId, dto.enabled);
  }

  /** Which features one shop has: Dorjee's switches and the shop's own. Any admin can set a shop up. */
  @Put("shops/:shopId/features")
  @Roles("super_admin", "admin_finance", "admin_support")
  updateFeatures(@Param("shopId") shopId: string, @Body() dto: UpdateShopFeaturesDto) {
    return this.adminService.updateShopFeatures(shopId, dto);
  }

  // Subscription changes by hand: extend, set an exact end date, or revoke.
  // Each one is recorded on the subscription with who made it and why.

  @Post("shops/:shopId/subscription/extend")
  @Roles("super_admin", "admin_finance")
  async extendSubscription(@Param("shopId") shopId: string, @Body() dto: ExtendSubscriptionDto, @CurrentUser() user: AuthUser) {
    await this.assertShop(shopId);
    return this.subscriptions.adminExtend(shopId, dto.amount, dto.unit, user.sub, dto.note);
  }

  @Post("shops/:shopId/subscription/set-end")
  @Roles("super_admin", "admin_finance")
  async setSubscriptionEnd(@Param("shopId") shopId: string, @Body() dto: SetSubscriptionEndDto, @CurrentUser() user: AuthUser) {
    await this.assertShop(shopId);
    return this.subscriptions.adminSetEnd(shopId, new Date(dto.endsAt), user.sub, dto.note);
  }

  @Post("shops/:shopId/subscription/revoke")
  @Roles("super_admin", "admin_finance")
  async revokeSubscription(@Param("shopId") shopId: string, @Body() dto: RevokeSubscriptionDto, @CurrentUser() user: AuthUser) {
    await this.assertShop(shopId);
    return this.subscriptions.adminRevoke(shopId, user.sub, dto.note);
  }

  private async assertShop(shopId: string) {
    if (!isValidObjectId(shopId) || !(await this.adminService.shopExists(shopId))) throw new NotFoundException("Shop not found");
  }

  // Read-only views of a shop's own records, for helping the shop.

  @Get("shops/:shopId/orders")
  @Roles("super_admin", "admin_finance", "admin_support")
  orders(@Param("shopId") shopId: string, @Query() query: PageQuery) {
    return this.shopData.orders(shopId, query);
  }

  @Get("shops/:shopId/orders/:orderId")
  @Roles("super_admin", "admin_finance", "admin_support")
  order(@Param("shopId") shopId: string, @Param("orderId") orderId: string) {
    return this.shopData.order(shopId, orderId);
  }

  @Get("shops/:shopId/customers")
  @Roles("super_admin", "admin_finance", "admin_support")
  customers(@Param("shopId") shopId: string, @Query() query: PageQuery) {
    return this.shopData.customers(shopId, query);
  }

  @Get("shops/:shopId/customers/:customerId")
  @Roles("super_admin", "admin_finance", "admin_support")
  customer(@Param("shopId") shopId: string, @Param("customerId") customerId: string) {
    return this.shopData.customer(shopId, customerId);
  }

  @Get("shops/:shopId/stock")
  @Roles("super_admin", "admin_finance", "admin_support")
  stock(@Param("shopId") shopId: string) {
    return this.shopData.stock(shopId);
  }
}
