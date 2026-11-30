import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { MongooseModule } from "@nestjs/mongoose";
import { AdminModule } from "./admin/admin.module";
import { AuthModule } from "./auth/auth.module";
import { BackupModule } from "./backup/backup.module";
import { CatalogModule } from "./catalog/catalog.module";
import { CouponsModule } from "./coupons/coupons.module";
import { CustomerPortalModule } from "./customer-portal/customer-portal.module";
import { CustomersModule } from "./customers/customers.module";
import { InventoryModule } from "./inventory/inventory.module";
import { NotificationsModule } from "./notifications/notifications.module";
import { OrdersModule } from "./orders/orders.module";
import { PaymentsModule } from "./payments/payments.module";
import { PermissionsModule } from "./permissions/permissions.module";
import { ShopsModule } from "./shops/shops.module";
import { SubscriptionsModule } from "./subscriptions/subscriptions.module";
import { UsersModule } from "./users/users.module";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: [".env", "../../.env"],
    }),
    MongooseModule.forRoot(process.env.MONGO_URI ?? "mongodb://127.0.0.1:27017/dorjee"),
    PermissionsModule,
    UsersModule,
    AuthModule,
    ShopsModule,
    CatalogModule,
    CustomersModule,
    CustomerPortalModule,
    OrdersModule,
    SubscriptionsModule,
    PaymentsModule,
    CouponsModule,
    AdminModule,
    BackupModule,
    NotificationsModule,
    InventoryModule,
  ],
})
export class AppModule {}
