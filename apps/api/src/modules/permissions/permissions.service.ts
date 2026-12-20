import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { AuthUser } from "../common/auth-user";
import { effectiveFeatures, isFeatureOn, PERMISSION_FEATURES } from "../shops/features";
import { Shop, ShopDocument } from "../shops/schemas/shop.schema";
import {
  CONFIGURABLE_ROLES,
  ConfigurableRole,
  DEFAULT_PERMISSIONS,
  FULL_ACCESS,
  meetsLevel,
  PERMISSION_LEVELS,
  PERMISSION_MODULES,
  PermissionLevel,
  PermissionMatrix,
  PermissionModule,
  RolePermissions,
} from "./permissions.constants";

@Injectable()
export class PermissionsService {
  constructor(@InjectModel(Shop.name) private readonly shopModel: Model<ShopDocument>) {}

  /** The shop's permission matrix: stored overrides merged over the defaults. */
  async getMatrix(shopId: string): Promise<PermissionMatrix> {
    const shop = await this.shopModel.findById(shopId).select("rolePermissions").lean();
    return this.matrixFrom(shop);
  }

  private matrixFrom(shop: { rolePermissions?: unknown } | null): PermissionMatrix {
    const stored = (shop?.rolePermissions ?? {}) as Partial<Record<string, Partial<RolePermissions>>>;

    const matrix = {} as PermissionMatrix;
    for (const role of CONFIGURABLE_ROLES) {
      matrix[role] = { ...DEFAULT_PERMISSIONS[role] };
      for (const module of PERMISSION_MODULES) {
        const level = stored[role]?.[module];
        if (level && (PERMISSION_LEVELS as readonly string[]).includes(level)) {
          matrix[role][module] = level;
        }
      }
    }
    return matrix;
  }

  /**
   * What one user can do in a shop. Owners and platform admins have full access,
   * except to modules switched off for the shop, which no one can open.
   */
  async forUser(user: AuthUser, shopId: string): Promise<RolePermissions> {
    const shop = await this.shopModel.findById(shopId).select("rolePermissions features adminFeatures").lean();
    const permissions: RolePermissions = this.hasFullAccess(user)
      ? { ...FULL_ACCESS }
      : (CONFIGURABLE_ROLES as readonly string[]).includes(user.role)
        ? { ...this.matrixFrom(shop)[user.role as ConfigurableRole] }
        : (Object.fromEntries(PERMISSION_MODULES.map((m) => [m, "none"])) as RolePermissions);
    for (const module of PERMISSION_FEATURES) if (!isFeatureOn(shop, module)) permissions[module] = "none";
    return permissions;
  }

  /** Every feature with whether this shop has it on. */
  async features(shopId: string) {
    return effectiveFeatures(await this.shopModel.findById(shopId).select("features adminFeatures").lean());
  }

  async can(user: AuthUser, shopId: string, module: PermissionModule, level: PermissionLevel) {
    const permissions = await this.forUser(user, shopId);
    return meetsLevel(permissions[module], level);
  }

  async updateMatrix(shopId: string, roles: Partial<Record<string, Partial<RolePermissions>>>) {
    const current = await this.getMatrix(shopId);
    for (const role of CONFIGURABLE_ROLES) {
      for (const module of PERMISSION_MODULES) {
        const level = roles[role]?.[module];
        if (level && (PERMISSION_LEVELS as readonly string[]).includes(level)) {
          current[role][module] = level;
        }
      }
    }
    await this.shopModel.updateOne({ _id: shopId }, { $set: { rolePermissions: current } });
    return current;
  }

  private hasFullAccess(user: AuthUser) {
    return user.role === "shop_owner" || user.role === "super_admin" || user.role.startsWith("admin");
  }
}
