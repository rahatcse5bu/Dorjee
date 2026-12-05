import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { CustomersModule } from "../customers/customers.module";
import { Customer, CustomerSchema } from "../customers/schemas/customer.schema";
import { Material, MaterialSchema } from "../inventory/schemas/material.schema";
import { Order, OrderSchema } from "../orders/schemas/order.schema";
import { Payment, PaymentSchema } from "../payments/schemas/payment.schema";
import { Shop, ShopSchema } from "../shops/schemas/shop.schema";
import { User, UserSchema } from "../users/schemas/user.schema";
import { AdminController } from "./admin.controller";
import { AdminShopDataService } from "./admin-shop-data.service";
import { AdminService } from "./admin.service";

@Module({
  imports: [
    CustomersModule,
    MongooseModule.forFeature([
      { name: Shop.name, schema: ShopSchema },
      { name: User.name, schema: UserSchema },
      { name: Order.name, schema: OrderSchema },
      { name: Customer.name, schema: CustomerSchema },
      { name: Payment.name, schema: PaymentSchema },
      { name: Material.name, schema: MaterialSchema },
    ]),
  ],
  controllers: [AdminController],
  providers: [AdminService, AdminShopDataService],
})
export class AdminModule {}
